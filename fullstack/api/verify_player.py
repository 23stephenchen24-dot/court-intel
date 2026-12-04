"""Record a game-specific availability check from an official NBA source."""

import argparse
from pathlib import Path
from urllib.parse import urlsplit

from db import connect


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--game-id", required=True)
    parser.add_argument("--player-id", required=True, type=int)
    parser.add_argument("--team", required=True)
    parser.add_argument("--status", required=True, choices=("expected", "questionable", "out"))
    parser.add_argument("--source", required=True)
    args = parser.parse_args()
    url = urlsplit(args.source)
    host = url.hostname or ""
    if url.scheme != "https" or not (host == "nba.com" or host.endswith(".nba.com")):
        parser.error("Use a source URL on the official NBA website")
    team = args.team.upper()
    with connect() as db:
        cursor = db.cursor()
        cursor.execute(Path(__file__).with_name("schema.sql").read_text())
        cursor.execute(
            """SELECT 1 FROM scheduled_games
               WHERE game_id = %s AND %s IN (away_team, home_team)
                 AND status_code = 1 AND now() < tipoff_utc""",
            (args.game_id, team),
        )
        if cursor.fetchone() is None:
            parser.error("No matching pregame schedule for this team")
        cursor.execute(
            "SELECT 1 FROM player_games WHERE player_id = %s LIMIT 1",
            (args.player_id,),
        )
        if cursor.fetchone() is None:
            parser.error("Import this player's history before recording availability")
        cursor.execute(
            """INSERT INTO game_player_status
                   (game_id, player_id, team, status, source_url, verified_at)
               VALUES (%s, %s, %s, %s, %s, now())
               ON CONFLICT (game_id, player_id) DO UPDATE SET
                   team = EXCLUDED.team, status = EXCLUDED.status,
                   source_url = EXCLUDED.source_url, verified_at = EXCLUDED.verified_at""",
            (args.game_id, args.player_id, team, args.status, args.source),
        )
    print(f"Recorded {args.status} for player {args.player_id} in game {args.game_id}")


if __name__ == "__main__":
    main()
