"""Evaluate the unchanged points model against equal weights on prior games."""

import argparse
import json
import math
from collections import deque
from datetime import date, timedelta
from itertools import groupby
from pathlib import Path

from db import connect
from model import MAX_SAMPLES, MIN_SAMPLES, MODEL_VERSION, historical_distribution
from schedule import today

EPSILON = 1e-6


def measure(predictions):
    count = len(predictions)
    buckets = [[] for _ in range(10)]
    brier_sum = loss_sum = 0.0
    for probability, outcome in predictions:
        probability = min(1.0, max(0.0, probability))
        brier_sum += (probability - outcome) ** 2
        observed_probability = probability if outcome else 1 - probability
        loss_sum -= math.log(max(EPSILON, observed_probability))
        buckets[min(9, int(probability * 10))].append((probability, outcome))

    return {
        "brier": brier_sum / count,
        "log_loss": loss_sum / count,
        "bins": [
            {
                "lower": index / 10,
                "upper": (index + 1) / 10,
                "count": len(bucket),
                "mean_probability": sum(p for p, _ in bucket) / len(bucket),
                "observed_rate": sum(y for _, y in bucket) / len(bucket),
            }
            for index, bucket in enumerate(buckets) if bucket
        ],
    }


def evaluate(rows, start, through):
    model, baseline = [], []
    evaluated_players = set()
    evaluation_dates = set()
    skipped = 0
    for player_id, player_games in groupby(rows, key=lambda row: row[0]):
        history = deque(maxlen=MAX_SAMPLES)
        for day, daily_games in groupby(player_games, key=lambda row: row[1]):
            scores = [points for _, _, points in daily_games]
            if day >= start:
                if len(history) < MIN_SAMPLES:
                    skipped += len(scores)
                else:
                    line = math.floor(sum(history) / len(history)) + 0.5
                    probability = math.fsum(
                        bin["probability"] for bin in historical_distribution(history)
                        if bin["points"] > line
                    )
                    baseline_probability = sum(points > line for points in history) / len(history)
                    for score in scores:
                        outcome = int(score > line)
                        model.append((probability, outcome))
                        baseline.append((baseline_probability, outcome))
                    evaluated_players.add(player_id)
                    evaluation_dates.add(day)
            history.extendleft(scores)

    if not model:
        raise ValueError("No eligible player games in this evaluation window")

    return {
        "model_version": MODEL_VERSION,
        "start": start.isoformat(),
        "through": through.isoformat(),
        "first_evaluated_game": min(evaluation_dates).isoformat(),
        "last_evaluated_game": max(evaluation_dates).isoformat(),
        "sample_count": len(model),
        "player_count": len(evaluated_players),
        "skipped_insufficient_history": skipped,
        "min_prior_games": MIN_SAMPLES,
        "max_prior_games": MAX_SAMPLES,
        "model": measure(model),
        "baseline": measure(baseline),
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--start", required=True, type=date.fromisoformat)
    parser.add_argument("--through", type=date.fromisoformat, default=today() - timedelta(days=1))
    args = parser.parse_args()
    if args.start > args.through or args.through >= today():
        parser.error("Select a completed evaluation window ending before today")

    with connect() as connection:
        cursor = connection.cursor()
        cursor.execute(Path(__file__).with_name("schema.sql").read_text())
        cursor.execute(
            """SELECT player_id, game_date, points FROM player_games
               WHERE game_date <= %s
               ORDER BY player_id, game_date, game_id""",
            (args.through,),
        )
        report = evaluate(cursor.fetchall(), args.start, args.through)
        cursor.execute(
            """INSERT INTO points_backtests
                   (model_version, start_date, through_date, generated_at, report)
               VALUES (%s, %s, %s, now(), %s::jsonb)
               ON CONFLICT (model_version, start_date, through_date)
               DO UPDATE SET generated_at = EXCLUDED.generated_at, report = EXCLUDED.report""",
            (MODEL_VERSION, args.start, args.through, json.dumps(report)),
        )
    print(json.dumps({key: report[key] for key in (
        "first_evaluated_game", "last_evaluated_game", "sample_count",
        "player_count", "skipped_insufficient_history",
    )}))
    for label in ("model", "baseline"):
        metrics = report[label]
        print(f"{label}: Brier {metrics['brier']:.5f}, log loss {metrics['log_loss']:.5f}")


if __name__ == "__main__":
    main()
