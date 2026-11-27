"""Evaluate the first four full weeks after a confirmed fix."""

from datetime import timedelta
from statistics import mean


def evaluate_followup(orders, fix_date, product, comparison, target):
    if not target > 0:
        raise ValueError("The recovery target must be positive.")
    # A week containing the deployment may mix behavior before and after it.
    start = fix_date + timedelta(days=7 - fix_date.weekday())
    weeks = [start + timedelta(weeks=offset) for offset in range(4)]
    gaps = []
    for family in (product, comparison):
        for week in weeks:
            observation = orders.get((family, week))
            if observation is None or observation[1]:
                gaps.append({"family": family, "week": week.isoformat(), "reason": "partial" if observation else "missing"})

    result = {
        "fix_date": fix_date.isoformat(),
        "start": start.isoformat(),
        "end": (weeks[-1] + timedelta(days=6)).isoformat(),
        "target": target,
        "gaps": gaps,
        "means": {},
        "status": "awaiting_data",
    }
    if gaps:
        return result

    means = {
        family: mean(orders[family, week][0] for week in weeks)
        for family in (product, comparison)
    }
    result["means"] = means
    result["status"] = "recovery_threshold_met" if means[product] >= target else "review_hypotheses"
    return result
