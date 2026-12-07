"""Import explicit player designations from an official NBA injury report PDF."""

import argparse
import io
import re
import unicodedata
from datetime import datetime
from pathlib import Path
from zoneinfo import ZoneInfo

import requests
from nba_api.stats.static import teams
from pypdf import PdfReader

from db import connect

REPORT = re.compile(r"https://ak-static\.cms\.nba\.com/referee/injury/Injury-Report_(\d{4}-\d{2}-\d{2})_(\d{2}_\d{2}[AP]M)\.pdf")
DESIGNATIONS = {"Available": "expected", "Probable": "expected", "Questionable": "questionable",
                "Doubtful": "questionable", "Out": "out"}
STATUS = re.compile(r"^(.+?)\s{2,}(Available|Probable|Questionable|Doubtful|Out)(?:\s|$)")
MATCHUP = re.compile(r"\b([A-Z]{3})\s*@\s*([A-Z]{3})\b")
DATE = re.compile(r"\b\d{2}/\d{2}/\d{4}\b")


def normalized(value):
    return "".join(c for c in unicodedata.normalize("NFKD", value.casefold()) if c.isalnum())


def report_entries(pages, slate_date, games, names):
    team_names = {
        team["abbreviation"]: re.compile(
            r"^" + r"\s+".join(map(re.escape, team["full_name"].split())) + r"\s+", re.I)
        for team in teams.get_teams()
    }
    day = matchup = team = None
    entries = {}
    for page in pages:
        lines = page.splitlines()
        header = next((i for i, line in enumerate(lines) if re.search(r"Injury\s+Report:", line)), None)
        if header is None:
            raise ValueError("NBA injury report page header missing")
        if header > len(lines) // 2:
            lines.reverse()
        for line in lines:
            cell = line.strip()
            date_match = DATE.search(cell)
            if date_match:
                day = datetime.strptime(date_match[0], "%m/%d/%Y").date()
            match = MATCHUP.search(cell)
            if match:
                matchup = tuple(match.groups())
                team = None
                cell = cell[match.end():].lstrip()
            if day != slate_date or matchup not in games:
                continue
            for code in matchup:
                prefix = team_names[code].match(cell)
                if prefix:
                    team = code
                    cell = cell[prefix.end():]
                    break
            row = STATUS.match(cell)
            if team is None or row is None or "," not in row[1]:
                continue
            last, first = row[1].split(",", 1)
            ids = names.get((team, normalized(first + last)), set())
            if len(ids) != 1:
                continue
            key = (games[matchup], next(iter(ids)), team)
            if key in entries and entries[key] != row[2]:
                raise ValueError("Conflicting NBA designations")
            entries[key] = row[2]
    return entries


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("url")
    args = parser.parse_args()
    match = REPORT.fullmatch(args.url)
    if match is None:
        parser.error("Provide an official NBA injury report PDF URL")
    published = datetime.strptime(" ".join(match.groups()), "%Y-%m-%d %I_%M%p").replace(
        tzinfo=ZoneInfo("America/New_York"))
    if published > datetime.now(published.tzinfo):
        parser.error("The report timestamp is in the future")
    response = requests.get(args.url, timeout=15, allow_redirects=False)
    response.raise_for_status()
    pages = [page.extract_text(extraction_mode="layout") for page in PdfReader(io.BytesIO(response.content)).pages]
    with connect() as connection:
        cursor = connection.cursor()
        cursor.execute(Path(__file__).with_name("schema.sql").read_text())
        cursor.execute("""SELECT game_id, away_team, home_team FROM scheduled_games
                          WHERE slate_date = %s AND tipoff_utc > %s""", (published.date(), published))
        games = {(away, home): game_id for game_id, away, home in cursor.fetchall()}
        cursor.execute("""SELECT DISTINCT ON (player_id) player_id, player_name, team
                          FROM player_games WHERE game_date <= %s
                          ORDER BY player_id, game_date DESC, game_id DESC""", (published.date(),))
        names = {}
        for player_id, name, team in cursor.fetchall():
            names.setdefault((team, normalized(name)), set()).add(player_id)
        entries = report_entries(pages, published.date(), games, names)
        if not entries:
            raise ValueError("No official designations matched the synced slate and player logs")
        cursor.executemany(
            """INSERT INTO game_player_status
                       (game_id, player_id, team, status, reported_status, source_url, verified_at)
               VALUES (%s, %s, %s, %s, %s, %s, %s)
               ON CONFLICT (game_id, player_id) DO UPDATE
               SET team = EXCLUDED.team, status = EXCLUDED.status, reported_status = EXCLUDED.reported_status,
                   source_url = EXCLUDED.source_url, verified_at = EXCLUDED.verified_at
               WHERE game_player_status.verified_at <= EXCLUDED.verified_at""",
            [(game_id, player_id, team, DESIGNATIONS[status], status, args.url, published)
             for (game_id, player_id, team), status in entries.items()],
        )
    print(f"Matched {len(entries)} official designations for {published.date()}")


if __name__ == "__main__":
    main()
