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


def main():
    parser = argparse.ArgumentParser(description="Import NBA regular season player games.")
    parser.add_argument("--player-id", type=int, help="Limit the import to one NBA player ID")
    parser.add_argument("--season", default="2025-26")
    args = parser.parse_args()
    frame = fetch_games(args.player_id, args.season)
    rows = []
    for game in frame.itertuples(index=False):
        minutes = float(game.MIN)
        if not math.isfinite(minutes) or minutes < 0:
            raise ValueError("Invalid NBA minutes value")
        if minutes == 0:
            continue
        player_id = int(game.PLAYER_ID)
        if (player_id <= 0 or (args.player_id is not None and player_id != args.player_id)
                or not str(game.GAME_ID).isdigit()):
            raise ValueError("NBA returned an unexpected player or game ID")
        rows.append((
            player_id, str(game.GAME_ID), date.fromisoformat(game.GAME_DATE[:10]),
            game.PLAYER_NAME, game.TEAM_ABBREVIATION, game.MATCHUP,
            int(game.PTS), minutes,
        ))
    if not rows or len({row[:2] for row in rows}) != len(rows):
        raise ValueError("NBA logs are empty or contain duplicate player/game records")

    with connect() as connection:
        cursor = connection.cursor()
        cursor.execute(Path(__file__).with_name("schema.sql").read_text())
        batch_size = 500
        for offset in range(0, len(rows), batch_size):
            batch = rows[offset:offset + batch_size]
            placeholders = ", ".join(["(%s, %s, %s, %s, %s, %s, %s, %s)"] * len(batch))
            cursor.execute(
                f"""INSERT INTO player_games
                        (player_id, game_id, game_date, player_name, team, matchup, points, minutes)
                    VALUES {placeholders}
                    ON CONFLICT (player_id, game_id) DO UPDATE SET
                        game_date = EXCLUDED.game_date, player_name = EXCLUDED.player_name,
                        team = EXCLUDED.team, matchup = EXCLUDED.matchup,
                        points = EXCLUDED.points, minutes = EXCLUDED.minutes,
                        ingested_at = now()""",
                tuple(value for row in batch for value in row),
            )
    player_count = len({row[0] for row in rows})
    print(f"Imported {len(rows)} NBA player-game rows for {player_count} players ({args.season})")



if __name__ == "__main__":
    main()
