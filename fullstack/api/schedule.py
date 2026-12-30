import argparse
import json
import re
from datetime import date, datetime
from pathlib import Path
from zoneinfo import ZoneInfo

import requests
from nba_api.stats.endpoints import ScoreboardV3
from requests.exceptions import RequestException

from db import connect

CENTRAL_TIME = ZoneInfo("America/Chicago")
GAMES_PAGE = "https://www.nba.com/games"
PAGE_DATA = re.compile(r'<script\b[^>]*\bid="__NEXT_DATA__"[^>]*>(.*?)</script>', re.DOTALL)


def today():
    return datetime.now(CENTRAL_TIME).date()


def parse_games_page(html, slate_date):
    script = PAGE_DATA.search(html)
    if script is None:
        raise ValueError("NBA games page is missing its schedule data")
    page = json.loads(script[1])["props"]["pageProps"]
    day = slate_date.isoformat()
    if page["hasError"] is not False or page["selectedDate"] != day:
        raise ValueError("NBA games page did not load the requested date")

    feed = page["gameCardFeed"]
    expected = page["allGamesInCurrentYear"][str(slate_date.year)].get(day, 0)
    games = []
    for module in feed["modules"]:
        for card in module["cards"]:
            if card["cardType"] != "game":
                continue
            game = card["cardData"]
            if game["leagueId"] != "00":
                continue
            games.append({
                **game,
                "gameTimeUTC": game["gameTimeUtc"],
                "gameLabel": "Emirates NBA Cup" if game.get("gameSubtype") == "in-season-knockout" else "",
            })
    if feed["nextPageToken"] or len(games) != expected:
        raise ValueError("NBA games page returned an incomplete schedule")
    return {"gameDate": day, "leagueId": "00", "games": games}


def fetch_schedule(slate_date):
    try:
        response = requests.get(
            GAMES_PAGE,
            params={"date": slate_date.isoformat()},
            headers={"User-Agent": "Court Intel NBA schedule"},
            timeout=(3, 6),
        )
        response.raise_for_status()
        board = parse_games_page(response.text, slate_date)
        normalize_schedule(board, slate_date)
        return board
    except (RequestException, ValueError, KeyError, TypeError, AttributeError):
        return ScoreboardV3(game_date=slate_date.isoformat(), timeout=5).get_dict()["scoreboard"]


def normalize_schedule(board, slate_date):
    if board["gameDate"] != slate_date.isoformat() or board["leagueId"] != "00":
        raise ValueError("NBA returned a different league or date")
    if not isinstance(board["games"], list):
        raise ValueError("NBA returned an invalid games list")

    rows = []
    for game in board["games"]:
        game_id = game["gameId"]
        tipoff = datetime.fromisoformat(game["gameTimeUTC"])
        away = game["awayTeam"]["teamTricode"]
        home = game["homeTeam"]["teamTricode"]
        status = int(game["gameStatus"])
        status_text = game["gameStatusText"]
        undecided_cup = status == 1 and game.get("gameLabel") == "Emirates NBA Cup" and (not away or not home)
        if not game_id.isascii() or not game_id.isdigit() or tipoff.utcoffset() is None:
            raise ValueError("NBA returned an invalid game identifier or time")
        if undecided_cup:
            away, home = away or "TBD", home or "TBD"
            status_text = "NBA Cup · Teams TBD"
        elif not away or not home or away == home:
            raise ValueError("NBA returned an invalid matchup")
        scores = (None, None)
        if status == 3:
            scores = tuple(game[side].get("score") for side in ("awayTeam", "homeTeam"))
            if any(type(score) is not int or score < 0 for score in scores) or scores[0] == scores[1]:
                raise ValueError("NBA returned an invalid final score")
        rows.append((slate_date, game_id, tipoff, away, home, status, status_text, *scores))
    if len({row[1] for row in rows}) != len(rows):
        raise ValueError("NBA returned duplicate games")
    return rows


def sync_schedule(slate_date):
    return store_schedule(slate_date, fetch_schedule(slate_date))


def store_schedule(slate_date, board):
    rows = normalize_schedule(board, slate_date)
    with connect() as connection:
        cursor = connection.cursor()
        cursor.execute(Path(__file__).with_name("schema.sql").read_text())
        cursor.execute(
            """INSERT INTO schedule_syncs (slate_date, synced_at) VALUES (%s, now())
               ON CONFLICT (slate_date) DO UPDATE SET synced_at = EXCLUDED.synced_at""",
            (slate_date,),
        )
        cursor.execute("DELETE FROM scheduled_games WHERE slate_date = %s", (slate_date,))
        if rows:
            cursor.executemany(
                """INSERT INTO scheduled_games
                   (slate_date, game_id, tipoff_utc, away_team, home_team, status_code, status_text, away_score, home_score)
                   VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s)""",
                rows,
            )
    return len(rows)


def main():
    parser = argparse.ArgumentParser(description="Sync the verified NBA schedule for one date.")
    parser.add_argument("--date", type=date.fromisoformat, default=today())
    args = parser.parse_args()
    count = sync_schedule(args.date)
    print(f"Synced {count} official NBA games for {args.date}")


if __name__ == "__main__":
    main()
