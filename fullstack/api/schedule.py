import argparse
import time
from datetime import date, datetime
from pathlib import Path
from zoneinfo import ZoneInfo

from nba_api.stats.endpoints import ScoreboardV3
from requests.exceptions import RequestException

from db import connect

CENTRAL_TIME = ZoneInfo("America/Chicago")


def today():
    return datetime.now(CENTRAL_TIME).date()


def fetch_schedule(slate_date):
    for attempt in range(3):
        try:
            return ScoreboardV3(
                game_date=slate_date.isoformat(),
                timeout=20,
            ).get_dict()["scoreboard"]
        except RequestException:
            if attempt == 2:
                raise
            time.sleep(2)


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
