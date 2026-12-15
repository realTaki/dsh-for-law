#!/usr/bin/env python3
"""Deterministic PRC Criminal Sentencing Adjustment & Probation Gate Checker (Python 3.9+, zero-dep).

Reference baseline: Supreme People's Court 'Guiding Opinions on Sentencing for Common Crimes (Trial)'
and PRC Criminal Law Articles 72 & 74.

NOTE: Outputs guideline adjustment intervals & statutory hard-gate checks for lawyer reference only;
never a prediction or guarantee of court outcome.
"""

from __future__ import annotations

import argparse
import json
import sys
from typing import Any

# Factor -> (label, min_pct, max_pct, direction: 'reduce' or 'increase', statutory_note)
FACTORS: dict[str, tuple[str, float, float, str, str]] = {
    "accessory": ("从犯", 0.20, 0.50, "reduce", "《刑法》第27条：应当从轻、减轻或者免除处罚（一般减少20%-50%）"),
    "attempt": ("犯罪未遂", 0.10, 0.50, "reduce", "《刑法》第23条：比照既遂犯从轻或者减轻处罚（一般减少50%以下）"),
    "voluntary_surrender": ("自首", 0.10, 0.40, "reduce", "《刑法》第67条第1款：一般减少基准刑40%以下，犯罪较轻可免除处罚"),
    "confession": ("坦白", 0.05, 0.20, "reduce", "《刑法》第67条第3款：一般减少基准刑20%以下；避免特别严重后果可减少30%-50%"),
    "meritorious_service": ("一般立功", 0.10, 0.20, "reduce", "《刑法》第68条：一般减少基准刑20%以下；重大立功减少20%-50%"),
    "restitution": ("退赃、退赔", 0.10, 0.30, "reduce", "一般减少基准刑30%以下（视退赔比例与主动性）"),
    "victim_forgiveness": ("取得被害人谅解", 0.10, 0.40, "reduce", "积极赔偿并取得谅解一般减少40%以下（未赔偿仅谅解一般20%以下）"),
    "plea_leniency": ("认罪认罚从宽", 0.10, 0.30, "reduce", "《刑诉法》第15条：一般减少基准刑30%以下（与自首/坦白不重复评价）"),
    "recidivist": ("累犯", 0.10, 0.40, "increase", "《刑法》第65/74条：应当从重处罚（一般增加10%-40%，不少于3个月），且绝对禁止缓刑"),
    "prior_conviction": ("前科（非累犯）", 0.05, 0.10, "increase", "一般增加基准刑10%以下"),
}


def evaluate_sentencing(
    baseline_months: float,
    factors: list[str],
    is_recidivist: bool = False,
    is_ringleader: bool = False,
    shows_remorse: bool = True,
    community_safe: bool = True,
) -> dict[str, Any]:
    if baseline_months <= 0:
        raise ValueError("baseline_months must be > 0")

    unknown = [f for f in factors if f not in FACTORS]
    if unknown:
        raise ValueError(f"Unknown factor(s): {unknown}. Valid: {sorted(FACTORS)}")

    effective_recidivist = is_recidivist or ("recidivist" in factors)
    if effective_recidivist and "recidivist" not in factors:
        factors = [*factors, "recidivist"]

    warnings: list[str] = []
    if "voluntary_surrender" in factors and "confession" in factors:
        warnings.append("OVERLAP_WARNING: 自首与坦白不重复评价，已按较高幅度的自首优先提示，请人工剔除重复项。")
    if "plea_leniency" in factors and ("voluntary_surrender" in factors or "confession" in factors):
        warnings.append("OVERLAP_NOTICE: 认罪认罚与自首/坦白同时存在时，不作简单机械相加，由法院综合把握从宽幅度（最高一般不超过60%）。")

    # Apply conservative (min reduction / max increase) and optimistic (max reduction / min increase) bounds
    total_reduce_min = 0.0
    total_reduce_max = 0.0
    total_inc_min = 0.0
    total_inc_max = 0.0
    applied_details = []

    for f in factors:
        label, lo, hi, direction, note = FACTORS[f]
        applied_details.append(
            {"key": f, "label": label, "direction": direction, "range_pct": [round(lo * 100), round(hi * 100)], "basis": note}
        )
        if direction == "reduce":
            total_reduce_min += lo
            total_reduce_max += hi
        else:
            total_inc_min += lo
            total_inc_max += hi

    # Cap combined non-statutory-mitigation reduction at 70% to avoid unrealistic zero/negative output
    capped_reduce_max = min(0.70, total_reduce_max)
    capped_reduce_min = min(0.60, total_reduce_min)

    low_months = max(1.0, round(baseline_months * (1.0 - capped_reduce_max + total_inc_min), 1))
    high_months = max(low_months, round(baseline_months * (1.0 - capped_reduce_min + total_inc_max), 1))

    # Statutory Probation Gate (Criminal Law Arts. 72 & 74)
    probation_barriers: list[str] = []
    if effective_recidivist:
        probation_barriers.append("《刑法》第74条硬禁令：累犯不适用缓刑。")
    if is_ringleader:
        probation_barriers.append("《刑法》第74条硬禁令：犯罪集团的首要分子不适用缓刑。")
    if low_months > 36.0:
        probation_barriers.append(f"《刑法》第72条硬门槛：测算最低刑期 {low_months} 个月超过36个月（三年有期徒刑上限）。")
    if not shows_remorse:
        probation_barriers.append("《刑法》第72条条件缺失：未体现悔罪表现。")
    if not community_safe:
        probation_barriers.append("《刑法》第72条条件缺失：存在再犯罪危险或社区矫正评估障碍。")

    if probation_barriers:
        probation_status = "PROBATION_STATUTORILY_BARRED"
    elif high_months <= 36.0:
        probation_status = "ELIGIBLE_WITHIN_3Y_RANGE"
    else:
        probation_status = "BORDERLINE_REQUIRES_STRONGER_MITIGATION"

    return {
        "baseline_months": baseline_months,
        "estimated_range_months": {"optimistic_low": low_months, "conservative_high": high_months},
        "applied_factors": applied_details,
        "probation_gate": {
            "status": probation_status,
            "barriers": probation_barriers,
        },
        "warnings": warnings,
        "disclaimer": "仅依据《常见犯罪量刑指导意见》及《刑法》第72/74条作区间测算与法定硬门禁核查，不构成对法院裁判结果的预测或承诺。",
    }


def main() -> int:
    parser = argparse.ArgumentParser(description="PRC Criminal Sentencing & Probation Gate Checker")
    parser.add_argument("--baseline-months", type=float, required=True, help="Baseline sentence in months")
    parser.add_argument(
        "--factors",
        nargs="*",
        default=[],
        choices=sorted(FACTORS),
        help="Applicable sentencing factors",
    )
    parser.add_argument("--recidivist", action="store_true")
    parser.add_argument("--ringleader", action="store_true")
    parser.add_argument("--no-remorse", action="store_true")
    parser.add_argument("--community-risk", action="store_true")
    args = parser.parse_args()

    out = evaluate_sentencing(
        baseline_months=args.baseline_months,
        factors=args.factors,
        is_recidivist=args.recidivist,
        is_ringleader=args.ringleader,
        shows_remorse=not args.no_remorse,
        community_safe=not args.community_risk,
    )
    print(json.dumps(out, ensure_ascii=False, indent=2))
    return 0


if __name__ == "__main__":
    sys.exit(main())
