"""Calculate a reproducible signal from the customer's weekly orders export."""

import argparse
import json
from datetime import date, timedelta
from math import isfinite
from pathlib import Path
from statistics import mean

from openpyxl import load_workbook


def read_orders(path):
    workbook = load_workbook(path, read_only=True, data_only=True)
    orders = {}
    try:
        header, *rows = workbook["Продажи"].values
        columns = {name: index for index, name in enumerate(header)}
        for row in rows:
            if row[columns["week_start"]] is None:
                continue
            family = row[columns["product_family"]]
            week = date.fromisoformat(str(row[columns["week_start"]])[:10])
            value = row[columns["orders_index"]]
            comment = row[columns["comment"]] or ""
            key = (family, week)
            if key in orders:
                raise ValueError(f"Duplicate order index for {family}, {week}")
            if week.weekday() != 0 or not isinstance(value, (int, float)) or not isfinite(value) or value < 0:
                raise ValueError(f"Invalid weekly observation for {family}, {week}")
            orders[key] = (value, "неполн" in comment.casefold())
    finally:
        workbook.close()
    return orders


def summarize(orders, periods, families, include_partial=False):
    windows = []
    for start, end in periods:
        weeks = [start + timedelta(days=offset) for offset in range(0, (end - start).days + 1, 7)]
        available = []
        excluded = []
        for week in weeks:
            observations = [orders.get((family, week)) for family in families]
            if any(observation is None for observation in observations):
                excluded.append({"week": week.isoformat(), "reason": "missing"})
            elif not include_partial and any(observation[1] for observation in observations):
                excluded.append({"week": week.isoformat(), "reason": "partial"})
            else:
                available.append(week)
        if not available:
            raise ValueError(f"No comparable weeks in {start} – {end}")
        windows.append({
            "start": start.isoformat(),
            "end": end.isoformat(),
            "weeks": [week.isoformat() for week in available],
            "excluded_weeks": excluded,
            "means": {family: mean(orders[family, week][0] for week in available) for family in families},
        })
    baseline, followup = windows
    change = {}
    for family in families:
        base = baseline["means"][family]
        change[family] = None if base == 0 else (followup["means"][family] / base - 1) * 100
    return {"baseline": baseline, "followup": followup, "change_percent": change}


def build_signal(workbook, periods, product, comparison, drop_threshold):
    families = (product, comparison)
    orders = read_orders(workbook)
    result = summarize(orders, periods, families)
    result["including_partial_weeks"] = summarize(orders, periods, families, include_partial=True)
    change = result["change_percent"][product]
    result.update({
        "metric": "self_service_orders_index",
        "product": product,
        "comparison": comparison,
        "drop_threshold_percent": drop_threshold,
        "signal_detected": None if change is None else change <= -drop_threshold,
        "source": f"{workbook.name} / Продажи",
    })
    return result


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("workbook", type=Path)
    parser.add_argument("--product", default="Kaspersky Endpoint Security")
    parser.add_argument("--comparison", default="Astra Linux Special Edition")
    parser.add_argument("--baseline", nargs=2, type=date.fromisoformat, default=(date(2026, 6, 29), date(2026, 9, 21)))
    parser.add_argument("--followup", nargs=2, type=date.fromisoformat, default=(date(2026, 10, 5), date(2026, 11, 16)))
    parser.add_argument("--drop-threshold", type=float, default=20, help="Alert threshold in percent")
    args = parser.parse_args()
    periods = (args.baseline, args.followup)
    if any(start > end or start.weekday() != 0 or end.weekday() != 0 for start, end in periods):
        parser.error("Each period must run from an earlier Monday to a later Monday or itself.")
    if args.baseline[1] >= args.followup[0]:
        parser.error("The baseline must end before the follow-up begins.")
    if args.product == args.comparison or not 0 < args.drop_threshold <= 100:
        parser.error("Choose distinct products and a drop threshold in (0, 100].")
    try:
        result = build_signal(args.workbook, periods, args.product, args.comparison, args.drop_threshold)
    except (OSError, KeyError, ValueError) as error:
        parser.error(str(error))
    print(json.dumps(result, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
