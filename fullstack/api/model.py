import math
from collections import defaultdict

MIN_SAMPLES = 5
MAX_SAMPLES = 40
MODEL_VERSION = "recency-weighted-replay-v1"


def historical_distribution(points_newest_first, minutes_ratio=1.0, pace=100):
    masses = defaultdict(float)
    for index, points in enumerate(points_newest_first):
        weight = 0.88 ** index
        outcome = math.floor(points * minutes_ratio * (pace / 100) + 0.5)
        masses[outcome] += weight
    total_weight = math.fsum(masses.values())
    return [
        {"points": points, "probability": weight / total_weight}
        for points, weight in sorted(masses.items())
    ]
