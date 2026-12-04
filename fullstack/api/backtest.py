"""Evaluate the unchanged points model against equal weights on prior games."""

import argparse
import json
import math
from collections import deque
from datetime import date, timedelta
from itertools import groupby
from pathlib import Path

from calibration import apply_monotone, fit_monotone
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


def evaluate(rows, start, through, fit_through=None):
    model, baseline = [], []
    fit, test = [], []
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
                        if fit_through is not None:
                            if day <= fit_through:
                                fit.append((probability, outcome))
                            else:
                                test.append((day, player_id, probability, outcome))
                    evaluated_players.add(player_id)
                    evaluation_dates.add(day)
            history.extendleft(scores)

    if not model:
        raise ValueError("No eligible player games in this evaluation window")

    report = {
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

    if fit_through is not None:
        report["calibration"] = evaluate_calibration(start, fit_through, fit, test)
    return report


def evaluate_calibration(start, fit_through, fit, test):
    if len(fit) < 100 or len(test) < 100 or len({outcome for _, outcome in fit}) < 2:
        raise ValueError("Insufficient resolved observations for a calibration comparison")

    knots = fit_monotone(measure(fit)["bins"])
    unadjusted = [(probability, outcome) for _, _, probability, outcome in test]
    adjusted = [(apply_monotone(knots, probability), outcome) for probability, outcome in unadjusted]
    return {
        "fit_start": start.isoformat(),
        "fit_through": fit_through.isoformat(),
        "fit_count": len(fit),
        "test_start": min(row[0] for row in test).isoformat(),
        "test_through": max(row[0] for row in test).isoformat(),
        "test_count": len(test),
        "test_player_count": len({row[1] for row in test}),
        "unadjusted": measure(unadjusted),
        "adjusted": measure(adjusted),
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--start", required=True, type=date.fromisoformat)
    parser.add_argument("--through", type=date.fromisoformat, default=today() - timedelta(days=1))
    parser.add_argument("--calibrate-through", type=date.fromisoformat,
                        help="Last date used to fit the calibration mapping")
    args = parser.parse_args()
    if args.start > args.through or args.through >= today():
        parser.error("Select a completed evaluation window ending before today")
    if args.calibrate_through is not None and not args.start <= args.calibrate_through < args.through:
        parser.error("Calibration must end before the evaluation window closes")

    with connect() as connection:
        cursor = connection.cursor()
        cursor.execute(Path(__file__).with_name("schema.sql").read_text())
        cursor.execute(
            """SELECT player_id, game_date, points FROM player_games
               WHERE game_date <= %s
               ORDER BY player_id, game_date, game_id""",
            (args.through,),
        )
        report = evaluate(cursor.fetchall(), args.start, args.through, args.calibrate_through)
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
    if "calibration" in report:
        comparison = report["calibration"]
        print(f"Calibration: {comparison['fit_count']} fit, {comparison['test_count']} held-out")
        for label in ("unadjusted", "adjusted"):
            metrics = comparison[label]
            print(f"{label}: Brier {metrics['brier']:.5f}, log loss {metrics['log_loss']:.5f}")


if __name__ == "__main__":
    main()
