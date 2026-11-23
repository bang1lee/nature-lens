"""Recalculate the four scores from the reviewed feature inventory."""
import csv
from pathlib import Path

weights = {"must": 3, "should": 2, "could": 1}
credit = {"yes": 1, "partial": 0.5, "no": 0}
with Path(__file__).with_name("features.csv").open(encoding="utf-8", newline="") as stream:
    rows = list(csv.DictReader(stream))

for column in ["before", "after", "strict_before", "strict_after"]:
    eligible = [row for row in rows if row["original"] == "yes" and row[column] != "skip"]
    possible = sum(weights[row["priority"]] for row in eligible)
    earned = sum(weights[row["priority"]] * credit[row[column]] for row in eligible)
    required = [row for row in eligible if row["priority"] == "must"]
    complete = sum(row[column] == "yes" for row in required)
    print(f"{column:13} {100 * earned / possible:5.1f} / 100   "
          f"must {complete}/{len(required)}   {len(eligible)} rows, weight {possible}")
