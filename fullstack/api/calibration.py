"""Fit a monotonic mapping from predicted probabilities to observed frequencies."""

from bisect import bisect_right


def fit_monotone(bins):
    # Pool adjacent bins whenever the observed rate decreases.
    blocks = []
    for bin in bins:
        count = bin["count"]
        blocks.append((count, count * bin["mean_probability"], count * bin["observed_rate"]))
        while len(blocks) >= 2:
            left, right = blocks[-2:]
            if left[2] / left[0] <= right[2] / right[0]:
                break
            blocks[-2:] = [(left[0] + right[0], left[1] + right[1], left[2] + right[2])]
    return [(predicted / count, observed / count) for count, predicted, observed in blocks]


def apply_monotone(knots, probability):
    i = bisect_right([predicted for predicted, _ in knots], probability)
    if i == 0:
        return knots[0][1]
    if i == len(knots):
        return knots[-1][1]
    lo_probability, lo_rate = knots[i - 1]
    hi_probability, hi_rate = knots[i]
    share = (probability - lo_probability) / (hi_probability - lo_probability)
    return lo_rate + share * (hi_rate - lo_rate)
