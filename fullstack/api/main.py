import json
from collections import defaultdict
from datetime import date, datetime, timedelta, timezone
from threading import Lock
from functools import lru_cache
from typing import Annotated, Literal

import pg8000.dbapi
from requests.exceptions import RequestException
from fastapi import FastAPI, HTTPException, Path, Query

from nba_api.live.nba.endpoints import boxscore

from db import connect
from model import MAX_SAMPLES, MIN_SAMPLES, MODEL_VERSION, RECENCY_DECAY, historical_distribution
from schedule import sync_schedule, today

app = FastAPI(title="Court Intel API", version="0.1.0")
PLAYER_ID = Annotated[int, Path(gt=0, le=2_147_483_647)]
Metric = Literal["PTS", "REB", "AST", "PRA"]
STAT_SQL = {"PTS": "points", "REB": "rebounds", "AST": "assists", "PRA": "(points + rebounds + assists)"}



@app.get("/api/backtests/points")
def get_points_backtest():
    try:
        with connect() as connection:
            cursor = connection.cursor()
            cursor.execute(
                """SELECT report::text, generated_at FROM points_backtests
                   WHERE model_version = %s
                   ORDER BY through_date DESC, generated_at DESC LIMIT 1""",
                (MODEL_VERSION,),
            )
            row = cursor.fetchone()
    except (pg8000.dbapi.Error, OSError):
        raise HTTPException(503, "Backtest data is unavailable") from None

    if row is None:
        raise HTTPException(404, "No completed points backtest")
    return {**json.loads(row[0]), "generated_at": row[1]}


SCHEDULE_LOOKAHEAD_DAYS = 5
SCHEDULE_LOOKBACK_DAYS = 2
schedule_sync_lock = Lock()


def read_schedule(slate_date):
    with connect() as connection:
        cursor = connection.cursor()
        cursor.execute(
            """SELECT sync.synced_at, game.game_id, game.tipoff_utc,
                      game.away_team, game.home_team, game.status_code, game.status_text,
                      (to_jsonb(game)->>'away_score')::integer,
                      (to_jsonb(game)->>'home_score')::integer
               FROM schedule_syncs AS sync
               LEFT JOIN scheduled_games AS game USING (slate_date)
               WHERE sync.slate_date = %s
               ORDER BY game.tipoff_utc, game.game_id""",
            (slate_date,),
        )
        return cursor.fetchall()


def needs_schedule_sync(rows):
    if not rows:
        return True
    return any("TBD" in row[3:5] for row in rows) and (
        datetime.now(timezone.utc) - rows[0][0] >= timedelta(minutes=30)
    )


@app.get("/api/schedule")
def get_schedule(day: date | None = None):
    current_day = today()
    slate_date = current_day if day is None else day
    try:
        rows = read_schedule(slate_date)
        if (
            current_day - timedelta(days=SCHEDULE_LOOKBACK_DAYS)
            <= slate_date
            <= current_day + timedelta(days=SCHEDULE_LOOKAHEAD_DAYS)
            and needs_schedule_sync(rows)
        ):
            with schedule_sync_lock:
                rows = read_schedule(slate_date)
                if needs_schedule_sync(rows):
                    try:
                        sync_schedule(slate_date)
                        rows = read_schedule(slate_date)
                    except (pg8000.dbapi.Error, OSError, RequestException, ValueError, KeyError, TypeError):
                        if not rows:
                            raise
    except (pg8000.dbapi.Error, OSError, RequestException, ValueError, KeyError, TypeError):
        raise HTTPException(503, "Schedule data is unavailable") from None

    return {
        "date": slate_date,
        "today": current_day,
        "synced_at": rows[0][0] if rows else None,
        "games": [
            {"id": game_id, "tipoff": tipoff, "away": away, "home": home,
             "status_code": status, "status_text": status_text, "away_score": away_score, "home_score": home_score}
            for _, game_id, tipoff, away, home, status, status_text, away_score, home_score in rows
            if game_id is not None
        ],
    }


@app.get("/api/games/{game_id}/box-score")
def get_box_score(game_id: Annotated[str, Path(pattern=r"^[0-9]{10}$")]):
    try:
        with connect() as connection:
            cursor = connection.cursor()
            cursor.execute(
                """SELECT player.player_id, player.player_name, player.team, player.minutes,
                          player.points, player.rebounds, player.assists
                   FROM player_games AS player
                   WHERE player.game_id = %s
                     AND EXISTS (
                         SELECT 1 FROM scheduled_games AS game
                         WHERE game.game_id = player.game_id AND game.slate_date = player.game_date
                           AND game.status_code = 3 AND player.team IN (game.away_team, game.home_team)
                     )
                   ORDER BY player.team, player.points DESC, player.player_name""",
                (game_id,),
            )
            rows = cursor.fetchall()
    except (pg8000.dbapi.Error, OSError):
        raise HTTPException(503, "Box score data is unavailable") from None
    return [
        {"id": player_id, "name": name, "team": team, "minutes": minutes,
         "points": pts, "rebounds": reb, "assists": ast,
         "pra": pts + reb + ast if reb is not None and ast is not None else None}
        for player_id, name, team, minutes, pts, reb, ast in rows
    ]


BOX_SCORE_FIELDS = {
    "minutes": "minutes", "points": "points", "rebounds": "reboundsTotal",
    "assists": "assists", "fgm": "fieldGoalsMade", "fga": "fieldGoalsAttempted",
    "ftm": "freeThrowsMade", "fta": "freeThrowsAttempted", "steals": "steals",
    "blocks": "blocks", "turnovers": "turnovers", "fouls": "foulsPersonal",
}


@lru_cache(maxsize=128)
def read_final_game(game_id):
    game = boxscore.BoxScore(game_id, timeout=8).get_dict()["game"]
    if game["gameId"] != game_id:
        raise ValueError("NBA returned a different game")
    if game["gameStatus"] != 3:
        raise HTTPException(404, "Final box score is not available")
    teams = []
    for side in ("awayTeam", "homeTeam"):
        team = game[side]
        players = []
        for player in team["players"]:
            if player["played"] != "1":
                continue
            stats = {key: player["statistics"][source] for key, source in BOX_SCORE_FIELDS.items()}
            players.append({
                "id": player["personId"], "name": player["name"], **stats,
                "pra": stats["points"] + stats["rebounds"] + stats["assists"],
            })
        if not players:
            raise ValueError("NBA returned an empty final box score")
        teams.append({"code": team["teamTricode"], "score": team["score"], "players": players})
    return {"id": game_id, "status": game["gameStatusText"], "teams": teams}


@app.get("/api/games/{game_id}/final-stats")
def get_final_stats(game_id: Annotated[str, Path(pattern=r"^[0-9]{10}$")]):
    try:
        return read_final_game(game_id)
    except (RequestException, OSError, KeyError, TypeError, ValueError):
        raise HTTPException(503, "Official NBA box score is unavailable") from None


@app.get("/api/players")
def list_players():
    try:
        with connect() as connection:
            cursor = connection.cursor()
            cursor.execute(
                """SELECT player_id, player_name, team
                   FROM (
                       SELECT DISTINCT ON (player_id) player_id, player_name, team
                       FROM player_games
                       ORDER BY player_id, game_date DESC, game_id DESC
                   ) AS latest
                   ORDER BY player_name, player_id"""
            )
            return [
                {"id": player_id, "name": name, "team": team}
                for player_id, name, team in cursor.fetchall()
            ]
    except (pg8000.dbapi.Error, OSError):
        raise HTTPException(503, "Player directory is unavailable") from None


@app.get("/api/form")
def get_recent_form(
    before: date,
    ids: Annotated[list[int], Query(min_length=1, max_length=80)],
):
    try:
        with connect() as connection:
            cursor = connection.cursor()
            cursor.execute(
                """SELECT requested.player_id, ARRAY(
                       SELECT points FROM player_games
                       WHERE player_id = requested.player_id AND game_date < %s
                       ORDER BY game_date DESC, game_id DESC LIMIT 5
                   ) AS recent_points
                   FROM unnest(CAST(%s AS bigint[])) AS requested(player_id)""",
                (before, list(dict.fromkeys(ids))),
            )
            return {player_id: scores[::-1] for player_id, scores in cursor.fetchall()}
    except (pg8000.dbapi.Error, OSError):
        raise HTTPException(503, "Recent form is unavailable") from None


@app.get("/api/board-probabilities")
def get_board_probabilities(
    day: date,
    ids: Annotated[list[int], Query(min_length=1, max_length=80)],
):
    try:
        with connect() as connection:
            cursor = connection.cursor()
            cursor.execute(
                """SELECT game.game_id, requested.player_id, report.status, report.reported_status,
                          history.points, history.rebounds, history.assists
                   FROM unnest(CAST(%s AS bigint[])) AS requested(player_id)
                   CROSS JOIN LATERAL (
                       SELECT team FROM player_games WHERE player_id = requested.player_id AND game_date < %s
                       ORDER BY game_date DESC, game_id DESC LIMIT 1
                   ) AS player
                   JOIN scheduled_games AS game
                     ON game.slate_date = %s AND player.team IN (game.away_team, game.home_team)
                     AND game.status_code = 1 AND game.tipoff_utc > now()
                   LEFT JOIN game_player_status AS report
                     ON report.game_id = game.game_id AND report.player_id = requested.player_id
                     AND report.team = player.team AND report.verified_at < game.tipoff_utc
                   CROSS JOIN LATERAL (
                       SELECT points, rebounds, assists, game_date, game_id FROM player_games
                       WHERE player_id = requested.player_id AND game_date < game.slate_date
                       ORDER BY game_date DESC, game_id DESC LIMIT %s
                   ) AS history
                   ORDER BY game.game_id, requested.player_id, history.game_date DESC, history.game_id DESC""",
                (list(dict.fromkeys(ids)), day, day, MAX_SAMPLES),
            )
            rows = cursor.fetchall()
    except (pg8000.dbapi.Error, OSError):
        raise HTTPException(503, "Board probabilities unavailable") from None

    samples = defaultdict(list)
    statuses = {}
    for game_id, player_id, status, reported_status, points, rebounds, assists in rows:
        key = f"{game_id}:{player_id}"
        statuses[key] = reported_status or (status.capitalize() if status else "Unverified")
        if status == "out" or reported_status == "Doubtful":
            continue
        samples[key].append((points, rebounds, assists))

    board = {}
    for key, status in statuses.items():
        history = samples.get(key, [])
        values = {
            "PTS": [points for points, _, _ in history],
            "REB": [rebounds for _, rebounds, _ in history if rebounds is not None],
            "AST": [assists for _, _, assists in history if assists is not None],
            "PRA": [points + rebounds + assists for points, rebounds, assists in history
                    if rebounds is not None and assists is not None],
        }
        board[key] = {
            "status": status,
            "recency_decay": RECENCY_DECAY,
            "sample_counts": {metric: len(scores) for metric, scores in values.items() if len(scores) >= MIN_SAMPLES},
            "distributions": {metric: historical_distribution(scores) for metric, scores in values.items()
                              if len(scores) >= MIN_SAMPLES},
        }
    return board


@app.get("/api/players/{player_id}/history")
def get_player_history(player_id: PLAYER_ID, before: date | None = None, metric: Metric = "PTS"):
    stat = STAT_SQL[metric]
    try:
        with connect() as connection:
            cursor = connection.cursor()
            cursor.execute(
                f"""SELECT game_id, game_date, matchup, points, minutes, {stat}
                   FROM player_games WHERE player_id = %s
                   AND (CAST(%s AS date) IS NULL OR game_date < %s) AND {stat} IS NOT NULL
                   ORDER BY game_date DESC, game_id DESC LIMIT 10""",
                (player_id, before, before),
            )
            return [
                {"id": game_id, "date": day, "matchup": matchup, "points": points, "minutes": minutes, "value": value}
                for game_id, day, matchup, points, minutes, value in cursor.fetchall()
            ]
    except (pg8000.dbapi.Error, OSError):
        raise HTTPException(503, "Player history is unavailable") from None


@app.get("/api/replays/{player_id}")
def get_replay(
    player_id: PLAYER_ID,
    minutes: Annotated[float | None, Query(ge=10, le=48)] = None,
    pace: Annotated[float, Query(ge=85, le=115)] = 100,
    metric: Metric = "PTS",
):
    stat = STAT_SQL[metric]
    try:
        with connect() as connection:
            cursor = connection.cursor()
            cursor.execute(
                f"""SELECT game_id, game_date, player_name, team, matchup, points, {stat}
                   FROM player_games WHERE player_id = %s
                   ORDER BY game_date DESC, game_id DESC LIMIT 1""",
                (player_id,),
            )
            target = cursor.fetchone()
            if target is None:
                raise HTTPException(404, "No imported games for this player")

            cursor.execute(
                f"""SELECT {stat}, minutes, ingested_at FROM player_games
                   WHERE player_id = %s AND game_date < %s AND {stat} IS NOT NULL
                   ORDER BY game_date DESC, game_id DESC LIMIT %s""",
                (player_id, target[1], MAX_SAMPLES),
            )
            history = cursor.fetchall()
    except (pg8000.dbapi.Error, OSError):
        raise HTTPException(503, "Historical game data is unavailable") from None

    model = predict(history, minutes, pace)
    model["metric"] = metric
    return {
        "mode": "historical_replay",
        "model": MODEL_VERSION,
        "player": {"id": player_id, "name": target[2], "team": target[3]},
        "game": {
            "id": target[0], "date": target[1], "matchup": target[4],
            "actual_points": target[5], "actual_value": target[6],
        },
        **model,
    }


def predict(history, minutes, pace):
    if len(history) < MIN_SAMPLES:
        raise HTTPException(422, "Insufficient prior games for a probability estimate")

    baseline_minutes = round(sum(row[1] for row in history[:10]) / len(history[:10]), 1)
    scenario_minutes = baseline_minutes if minutes is None else minutes
    distribution = historical_distribution([row[0] for row in history], scenario_minutes / baseline_minutes, pace)
    return {
        "source": "NBA Stats PlayerGameLogs",
        "samples": len(history),
        "recency_decay": RECENCY_DECAY,
        "data_updated_at": max(row[2] for row in history),
        "baseline_minutes": baseline_minutes,
        "scenario": {"minutes": scenario_minutes, "pace": pace},
        "distribution": distribution,
    }


@app.get("/api/games/{game_id}/forecasts/{player_id}")
def get_forecast(
    game_id: Annotated[str, Path(pattern=r"^[0-9]{10}$")],
    player_id: PLAYER_ID,
    minutes: Annotated[float | None, Query(ge=10, le=48)] = None,
    pace: Annotated[float, Query(ge=85, le=115)] = 100,
    metric: Metric = "PTS",
):
    stat = STAT_SQL[metric]
    try:
        with connect() as connection:
            cursor = connection.cursor()
            cursor.execute(
                """SELECT game.slate_date, game.tipoff_utc, game.away_team, game.home_team,
                          game.status_code = 1 AND now() < game.tipoff_utc,
                          participation.team, participation.status, participation.source_url,
                          participation.verified_at, participation.reported_status
                   FROM scheduled_games AS game
                   LEFT JOIN game_player_status AS participation
                       ON participation.game_id = game.game_id AND participation.player_id = %s
                       AND participation.team IN (game.away_team, game.home_team)
                       AND participation.verified_at < game.tipoff_utc
                   WHERE game.game_id = %s
                   ORDER BY game.slate_date DESC LIMIT 1""",
                (player_id, game_id),
            )
            game = cursor.fetchone()
            if game is None:
                raise HTTPException(404, "Game schedule has not been synced")
            slate_date, tipoff, away, home, pregame, team, status, source, verified_at, reported_status = game
            if not pregame:
                raise HTTPException(409, "pregame_closed")
            if status is None:
                raise HTTPException(409, "availability_unverified")
            availability = {
                "status": reported_status or status.capitalize(),
                "source_url": source,
                "verified_at": verified_at.isoformat(),
            }
            if status != "expected":
                raise HTTPException(409, availability)

            cursor.execute(
                f"""SELECT {stat}, minutes, ingested_at, player_name FROM player_games
                   WHERE player_id = %s AND game_date < %s AND {stat} IS NOT NULL
                   ORDER BY game_date DESC, game_id DESC LIMIT %s""",
                (player_id, slate_date, MAX_SAMPLES),
            )
            history = cursor.fetchall()
    except (pg8000.dbapi.Error, OSError):
        raise HTTPException(503, "Forecast data is unavailable") from None

    model = predict(history, minutes, pace)
    model["metric"] = metric
    return {
        "mode": "pregame",
        "model": MODEL_VERSION,
        "player": {"id": player_id, "name": history[0][3], "team": team},
        "game": {"id": game_id, "date": slate_date, "tipoff": tipoff, "matchup": f"{away} @ {home}"},
        "availability": availability,
        **model,
    }
