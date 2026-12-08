import argparse
import math
import time
from datetime import date
from pathlib import Path

from nba_api.stats.endpoints.playergamelogs import PlayerGameLogs
from requests.exceptions import RequestException

from db import connect


def fetch_games(player_id, season):
    for attempt in range(3):
        try:
            return PlayerGameLogs(
                player_id_nullable=str(player_id) if player_id is not None else '',
                season_nullable=season,
                season_type_nullable="Regular Season",
                timeout=20,
            ).get_data_frames()[0]
        except RequestException:
            if attempt == 2:
                raise
            time.sleep(2)


def normalize_games(frame, requested_player_id=None):
    rows = []
    for game in frame.itertuples(index=False):
        minutes = float(game.MIN)
        if not math.isfinite(minutes) or minutes < 0:
            raise ValueError("Invalid NBA minutes value")
        if minutes == 0:
            continue
        player_id = float(game.PLAYER_ID)
        game_id = str(game.GAME_ID)
        if (not player_id.is_integer() or player_id <= 0
                or (requested_player_id is not None and player_id != requested_player_id)
                or len(game_id) != 10 or not game_id.isascii() or not game_id.isdigit()):
            raise ValueError("NBA returned an unexpected player or game ID")
        fields = (game.PLAYER_NAME, game.TEAM_ABBREVIATION, game.MATCHUP)
        if any(not isinstance(value, str) or not value.strip() for value in fields):
            raise ValueError("NBA returned a blank name, team, or matchup")
        box_score = tuple(float(value) for value in (game.PTS, game.REB, game.AST))
        if any(not value.is_integer() or value < 0 for value in box_score):
            raise ValueError("NBA returned a non-integer or negative box-score value")
        rows.append((
            int(player_id), game_id, date.fromisoformat(game.GAME_DATE[:10]),
            *(value.strip() for value in fields), *(int(value) for value in box_score), minutes,
        ))
    if not rows or len({row[:2] for row in rows}) != len(rows):
        raise ValueError("NBA logs are empty or contain duplicate player/game records")
    return rows


def store_player_games(rows):
    with connect() as connection:
        cursor = connection.cursor()
        cursor.execute(Path(__file__).with_name("schema.sql").read_text())
        batch_size = 500
        for offset in range(0, len(rows), batch_size):
            batch = rows[offset:offset + batch_size]
            placeholders = ", ".join(["(%s, %s, %s, %s, %s, %s, %s, %s, %s, %s)"] * len(batch))
            cursor.execute(
                f"""INSERT INTO player_games
                        (player_id, game_id, game_date, player_name, team, matchup, points, rebounds, assists, minutes)
                    VALUES {placeholders}
                    ON CONFLICT (player_id, game_id) DO UPDATE SET
                        game_date = EXCLUDED.game_date, player_name = EXCLUDED.player_name,
                        team = EXCLUDED.team, matchup = EXCLUDED.matchup,
                        points = EXCLUDED.points, rebounds = EXCLUDED.rebounds,
                        assists = EXCLUDED.assists, minutes = EXCLUDED.minutes,
                        ingested_at = now()""",
                tuple(value for row in batch for value in row),
            )


def main():
    parser = argparse.ArgumentParser(description="Import NBA regular season player games.")
    parser.add_argument("--player-id", type=int, help="Limit the import to one NBA player ID")
    parser.add_argument("--season", default="2025-26")
    args = parser.parse_args()
    frame = fetch_games(args.player_id, args.season)
    rows = normalize_games(frame, args.player_id)

    store_player_games(rows)
    player_count = len({row[0] for row in rows})
    print(f"Imported {len(rows)} NBA player-game rows for {player_count} players ({args.season})")


if __name__ == "__main__":
    main()
