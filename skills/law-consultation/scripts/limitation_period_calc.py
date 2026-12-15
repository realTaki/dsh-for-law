#!/usr/bin/env python3
"""Deterministic PRC limitation-period calculator & party ID/age consistency checker.

Zero third-party dependencies; compatible with Python 3.9+.

Subcommands:
1. deadline  --type <rule> --start YYYY-MM-DD [--as-of YYYY-MM-DD]
   Computes exact statutory expiration date, remaining days, and urgency tier.
2. check-id  --id <18-digit-id> [--claimed-age N] [--as-of YYYY-MM-DD]
   Validates PRC 18-digit Resident ID checksum (GB 11643-1999), birth date, gender, and age consistency.
3. batch     --input <cases.json> [--as-of YYYY-MM-DD]
   Batch-checks deadlines across multiple cases and sorts by urgency.
"""

from __future__ import annotations

import argparse
import calendar
import json
import sys
from datetime import date, timedelta
from pathlib import Path
from typing import Any

# (years, months, days, statutory_basis, label, is_preclusive)
RULES: dict[str, tuple[int, int, int, str, str, bool]] = {
    "civil_general": (3, 0, 0, "《民法典》第188条", "普通民事诉讼时效（3年）", False),
    "civil_max": (20, 0, 0, "《民法典》第188条", "民事权利最长保护期（20年）", True),
    "intl_sale": (4, 0, 0, "《民法典》第594条", "国际货物买卖/技术进出口合同争议（4年）", False),
    "labor_arbitration": (1, 0, 0, "《劳动争议调解仲裁法》第27条", "劳动争议仲裁时效（1年）", False),
    "labor_lawsuit_after_award": (0, 0, 15, "《劳动争议调解仲裁法》第48/49条", "不服劳动仲裁裁决起诉期（15日）", True),
    "admin_reconsideration": (0, 0, 60, "《行政复议法》第20条", "行政复议申请期限（60日）", False),
    "admin_lawsuit_direct": (0, 6, 0, "《行政诉讼法》第46条", "直接提起行政诉讼期限（6个月）", False),
    "admin_lawsuit_after_reconsideration": (0, 0, 15, "《行政诉讼法》第45条", "复议后提起行政诉讼期限（15日）", True),
    "state_compensation": (2, 0, 0, "《国家赔偿法》第39条", "国家赔偿请求时效（2年）", False),
    "revocation_mistake": (0, 0, 90, "《民法典》第152条", "重大误解撤销权（90日除斥期间）", True),
    "revocation_fraud_coercion": (1, 0, 0, "《民法典》第152条", "欺诈/胁迫/显失公平撤销权（1年除斥期间）", True),
    "creditor_revocation": (1, 0, 0, "《民法典》第541条", "债权人撤销权（知道事由起1年除斥期间）", True),
    "life_insurance": (5, 0, 0, "《保险法》第26条", "人寿保险给付请求权（5年）", False),
}

ID_WEIGHTS = [7, 9, 10, 5, 8, 4, 2, 1, 6, 3, 7, 9, 10, 5, 8, 4, 2]
ID_CHECK_MAP = "10X98765432"


def add_years_months(d: date, years: int, months: int, days: int) -> date:
    if days:
        return d + timedelta(days=days)
    total_months = d.month - 1 + months
    target_year = d.year + years + total_months // 12
    target_month = total_months % 12 + 1
    last_day = calendar.monthrange(target_year, target_month)[1]
    return date(target_year, target_month, min(d.day, last_day))


def calc_deadline(rule_key: str, start_str: str, as_of_str: str | None = None) -> dict[str, Any]:
    if rule_key not in RULES:
        raise ValueError(f"Unknown rule '{rule_key}'. Valid: {sorted(RULES)}")
    start_d = date.fromisoformat(start_str)
    as_of_d = date.fromisoformat(as_of_str) if as_of_str else date.today()
    years, months, days, basis, label, is_preclusive = RULES[rule_key]
    expiry_d = add_years_months(start_d, years, months, days)
    remaining = (expiry_d - as_of_d).days

    if remaining < 0:
        urgency = "EXPIRED"
        note = "已届满！如属诉讼时效须立即核查是否存在中止/中断事由；如属除斥期间原则上不可恢复。"
    elif remaining <= 30:
        urgency = "CRITICAL_30D"
        note = "距届满不足30天，必须立即采取立案、仲裁或书面送达催告等行动。"
    elif remaining <= 90:
        urgency = "URGENT_90D"
        note = "距届满不足90天，建议尽快启动中断时效或立案准备。"
    else:
        urgency = "SAFE"
        note = "仍在法定期间内，仍须注意保留持续沟通/履约证据并留意法定节假日顺延规则。"

    return {
        "rule": rule_key,
        "label": label,
        "statutory_basis": basis,
        "is_preclusive_period": is_preclusive,
        "start_date": start_d.isoformat(),
        "as_of_date": as_of_d.isoformat(),
        "expiry_date": expiry_d.isoformat(),
        "remaining_days": remaining,
        "urgency": urgency,
        "note": note,
    }


def check_prc_id(id_num: str, claimed_age: int | None = None, as_of_str: str | None = None) -> dict[str, Any]:
    cleaned = id_num.strip().upper()
    as_of_d = date.fromisoformat(as_of_str) if as_of_str else date.today()
    errors: list[str] = []

    if len(cleaned) != 18:
        return {"valid": False, "errors": [f"长度错误：应为18位，实际为{len(cleaned)}位"]}
    if not cleaned[:17].isdigit() or cleaned[17] not in "0123456789X":
        return {"valid": False, "errors": ["格式错误：前17位须为数字，第18位须为数字或X"]}

    try:
        dob = date(int(cleaned[6:10]), int(cleaned[10:12]), int(cleaned[12:14]))
    except ValueError:
        return {"valid": False, "errors": [f"出生日期非法：{cleaned[6:14]}"]}

    expected_check = ID_CHECK_MAP[sum(int(cleaned[i]) * ID_WEIGHTS[i] for i in range(17)) % 11]
    if cleaned[17] != expected_check:
        errors.append(f"校验位错误：末位为 {cleaned[17]}，按 GB 11643-1999 应为 {expected_check}")

    age = as_of_d.year - dob.year - ((as_of_d.month, as_of_d.day) < (dob.month, dob.day))
    gender = "男" if int(cleaned[16]) % 2 == 1 else "女"

    age_mismatch = False
    if claimed_age is not None and claimed_age != age:
        age_mismatch = True
        errors.append(f"年龄不一致：当事人自报 {claimed_age} 岁，按身份证出生日期 {dob.isoformat()} 截至 {as_of_d.isoformat()} 实际周岁为 {age} 岁")

    return {
        "valid": len(errors) == 0,
        "birth_date": dob.isoformat(),
        "computed_age": age,
        "gender": gender,
        "claimed_age": claimed_age,
        "age_mismatch": age_mismatch,
        "errors": errors,
    }


def run_batch(path: str, as_of_str: str | None = None) -> dict[str, Any]:
    cases = json.loads(Path(path).read_text(encoding="utf-8"))
    if not isinstance(cases, list):
        raise ValueError("Batch file must be a JSON list.")
    results = []
    for idx, c in enumerate(cases, 1):
        res = calc_deadline(c["rule"], c["start_date"], as_of_str or c.get("as_of_date"))
        res["case_name"] = c.get("case_name", f"Case-{idx}")
        results.append(res)
    results.sort(key=lambda r: r["remaining_days"])
    return {
        "total": len(results),
        "expired_count": sum(1 for r in results if r["urgency"] == "EXPIRED"),
        "critical_30d_count": sum(1 for r in results if r["urgency"] == "CRITICAL_30D"),
        "urgent_90d_count": sum(1 for r in results if r["urgency"] == "URGENT_90D"),
        "cases_sorted_by_urgency": results,
    }


def main() -> int:
    parser = argparse.ArgumentParser(description="PRC Limitation Period & Party ID Validator")
    sub = parser.add_subparsers(dest="cmd", required=True)

    p1 = sub.add_parser("deadline", help="Calculate statutory deadline")
    p1.add_argument("--type", required=True, choices=sorted(RULES))
    p1.add_argument("--start", required=True, help="Start date YYYY-MM-DD")
    p1.add_argument("--as-of", help="Reference date YYYY-MM-DD (default: today)")

    p2 = sub.add_parser("check-id", help="Validate PRC 18-digit ID & age consistency")
    p2.add_argument("--id", required=True, help="18-digit PRC ID number")
    p2.add_argument("--claimed-age", type=int, help="Optional claimed age for cross-check")
    p2.add_argument("--as-of", help="Reference date YYYY-MM-DD")

    p3 = sub.add_parser("batch", help="Batch-check deadlines from JSON list")
    p3.add_argument("--input", required=True, help="Path to cases JSON")
    p3.add_argument("--as-of", help="Reference date YYYY-MM-DD")

    args = parser.parse_args()
    if args.cmd == "deadline":
        out = calc_deadline(args.type, args.start, args.as_of)
    elif args.cmd == "check-id":
        out = check_prc_id(args.id, args.claimed_age, args.as_of)
    else:
        out = run_batch(args.input, args.as_of)

    print(json.dumps(out, ensure_ascii=False, indent=2))
    return 0


if __name__ == "__main__":
    sys.exit(main())
