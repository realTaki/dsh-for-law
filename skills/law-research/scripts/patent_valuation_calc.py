#!/usr/bin/env python3
"""Deterministic 5-Dimension Patent Valuation & Statutory Remaining Life Calculator (Python 3.9+, zero-dep).

Weights:
- technical: 25%
- legal:     25%
- market:    25%
- economic:  15%
- strategic: 10%

Statutory PRC patent terms (from filing date, Patent Law Art. 42):
- invention:     20 years
- utility_model: 10 years
- design:        15 years (filed on/after 2021-06-01), 10 years (filed before 2021-06-01)
"""

from __future__ import annotations

import argparse
import calendar
import json
import sys
from datetime import date
from pathlib import Path
from typing import Any

WEIGHTS = {
    "technical": 0.25,
    "legal": 0.25,
    "market": 0.25,
    "economic": 0.15,
    "strategic": 0.10,
}

DESIGN_15Y_EFFECTIVE = date(2021, 6, 1)


def add_years(d: date, years: int) -> date:
    target_year = d.year + years
    last_day = calendar.monthrange(target_year, d.month)[1]
    return date(target_year, d.month, min(d.day, last_day))


def evaluate_patent(
    name: str,
    patent_type: str,
    filing_date: str,
    technical: float,
    legal: float,
    market: float,
    economic: float,
    strategic: float,
    legal_status: str = "valid",
    as_of: str | None = None,
) -> dict[str, Any]:
    scores = {
        "technical": technical,
        "legal": legal,
        "market": market,
        "economic": economic,
        "strategic": strategic,
    }
    for k, v in scores.items():
        if not (0.0 <= v <= 100.0):
            raise ValueError(f"Dimension '{k}' score must be between 0 and 100 (got {v}).")

    f_date = date.fromisoformat(filing_date)
    ref_date = date.fromisoformat(as_of) if as_of else date.today()

    if patent_type == "invention":
        term_years = 20
    elif patent_type == "utility_model":
        term_years = 10
    elif patent_type == "design":
        term_years = 15 if f_date >= DESIGN_15Y_EFFECTIVE else 10
    else:
        raise ValueError(f"Unsupported patent_type: {patent_type}")

    expiry = add_years(f_date, term_years)
    rem_days = (expiry - ref_date).days
    rem_years = round(max(0.0, rem_days / 365.25), 2)

    weighted = {k: round(scores[k] * WEIGHTS[k], 2) for k in WEIGHTS}
    total_score = round(sum(weighted.values()), 2)

    warnings: list[str] = []
    if legal_status.lower() not in {"valid", "active", "pending", "有效", "审中"}:
        warnings.append(f"NON_ACTIVE_STATUS: legal_status='{legal_status}'; patent may have zero enforceable value.")
    if rem_days <= 0:
        warnings.append("EXPIRED_PATENT: statutory protection term has expired.")
    elif rem_years < 3.0:
        warnings.append(f"SHORT_REMAINING_LIFE: only {rem_years} years remaining; commercial licensing window is narrow.")

    if total_score >= 85:
        grade = "A"
        tier_label = "核心高价值专利（建议重点运营/许可/质押融资）"
    elif total_score >= 75:
        grade = "B"
        tier_label = "较高价值专利（适合产品防御、交叉许可或组合转让）"
    elif total_score >= 60:
        grade = "C"
        tier_label = "中等价值专利（常规防御性持有，关注年费投入产出比）"
    elif total_score >= 45:
        grade = "D"
        tier_label = "偏低价值专利（建议评估缩减维护范围或打包处置）"
    else:
        grade = "E"
        tier_label = "低价值/高风险专利（建议考虑放弃维持以节约年费）"

    return {
        "name": name,
        "patent_type": patent_type,
        "legal_status": legal_status,
        "filing_date": f_date.isoformat(),
        "statutory_term_years": term_years,
        "expiry_date": expiry.isoformat(),
        "remaining_years": rem_years,
        "dimension_scores": scores,
        "weighted_contributions": weighted,
        "total_score": total_score,
        "grade": grade,
        "tier_label": tier_label,
        "warnings": warnings,
    }


def run_portfolio(path: str, as_of: str | None = None) -> dict[str, Any]:
    items = json.loads(Path(path).read_text(encoding="utf-8"))
    if not isinstance(items, list):
        raise ValueError("Portfolio JSON must be a list of patent objects.")
    results = [evaluate_patent(**{**item, "as_of": as_of or item.get("as_of")}) for item in items]
    results.sort(key=lambda r: r["total_score"], reverse=True)
    grade_dist: dict[str, int] = {g: 0 for g in ("A", "B", "C", "D", "E")}
    for r in results:
        grade_dist[r["grade"]] += 1
    avg_score = round(sum(r["total_score"] for r in results) / len(results), 2) if results else 0.0
    return {
        "portfolio_count": len(results),
        "average_score": avg_score,
        "grade_distribution": grade_dist,
        "patents_ranked": results,
    }


def main() -> int:
    parser = argparse.ArgumentParser(description="5-Dimension Patent Valuation Calculator")
    sub = parser.add_subparsers(dest="cmd", required=True)

    p1 = sub.add_parser("single", help="Evaluate one patent")
    p1.add_argument("--name", required=True)
    p1.add_argument("--type", required=True, choices=["invention", "utility_model", "design"])
    p1.add_argument("--filing-date", required=True, help="YYYY-MM-DD")
    p1.add_argument("--technical", type=float, required=True)
    p1.add_argument("--legal", type=float, required=True)
    p1.add_argument("--market", type=float, required=True)
    p1.add_argument("--economic", type=float, required=True)
    p1.add_argument("--strategic", type=float, required=True)
    p1.add_argument("--status", default="valid")
    p1.add_argument("--as-of", help="Reference date YYYY-MM-DD")

    p2 = sub.add_parser("batch", help="Evaluate a JSON portfolio of patents")
    p2.add_argument("--input", required=True)
    p2.add_argument("--as-of", help="Reference date YYYY-MM-DD")

    args = parser.parse_args()
    if args.cmd == "single":
        out = evaluate_patent(
            name=args.name,
            patent_type=args.type,
            filing_date=args.filing_date,
            technical=args.technical,
            legal=args.legal,
            market=args.market,
            economic=args.economic,
            strategic=args.strategic,
            legal_status=args.status,
            as_of=args.as_of,
        )
    else:
        out = run_portfolio(args.input, args.as_of)

    print(json.dumps(out, ensure_ascii=False, indent=2))
    return 0


if __name__ == "__main__":
    sys.exit(main())
