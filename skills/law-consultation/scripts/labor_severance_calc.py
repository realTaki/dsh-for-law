#!/usr/bin/env python3
"""Deterministic China labor termination severance calculator (《劳动合同法》第40、47、87条).

Computes:
- Statutory tenure coefficient N (满1年=1; 6个月以上不满1年=1; 不满6个月=0.5)
- High-earner statutory dual cap (monthly_wage > 3 * local_avg_wage -> base capped at 3x AND years capped at 12)
- Statutory N (经济补偿), N+1 (含一个月代通知金，按上月工资口径可选), and 2N (违法解除赔偿金)
- Optional unused annual leave extra pay estimate (200% extra on top of normal daily wage, 21.75 divisor)

Note: This script enforces arithmetic accuracy under national baseline rules. Local judicial
practice (e.g., whether pre-2008 tenure segments separately, bonus/allowance inclusion, or
2N cap details) must be verified with local rules via `law-research`.
"""

from __future__ import annotations

import argparse
import json
import math
from datetime import date


def calc_months_between(start: date, end: date) -> tuple[int, int, int]:
    """Return (full_years, remaining_months, remaining_days) roughly aligned with calendar dates."""
    if end < start:
        raise ValueError("end_date cannot be earlier than start_date")
    years = end.year - start.year
    months = end.month - start.month
    days = end.day - start.day
    if days < 0:
        months -= 1
        days += 30
    if months < 0:
        years -= 1
        months += 12
    return years, months, days


def tenure_to_n(years: int, months: int, days: int = 0) -> float:
    """《劳动合同法》第47条：每满一年支付一个月工资；六个月以上不满一年的按一年计算；不满六个月的支付半个月工资。"""
    if years == 0 and months == 0 and days == 0:
        return 0.0
    extra = 0.0
    if months > 6 or (months == 6 and days >= 0):
        extra = 1.0
    elif months > 0 or days > 0:
        extra = 0.5
    return float(years) + extra


def compute_severance(
    monthly_wage: float,
    local_avg_wage: float | None,
    years: int,
    months: int,
    days: int = 0,
    last_month_wage: float | None = None,
    unused_leave_days: float = 0.0,
) -> dict:
    raw_n = tenure_to_n(years, months, days)
    cap_triggered = False
    cap_base = monthly_wage
    effective_n = raw_n

    if local_avg_wage is not None and local_avg_wage > 0:
        triple_avg = round(local_avg_wage * 3.0, 2)
        if monthly_wage > triple_avg:
            cap_triggered = True
            cap_base = triple_avg
            effective_n = min(raw_n, 12.0)
    else:
        triple_avg = None

    n_amount = round(effective_n * cap_base, 2)
    notice_pay = round(last_month_wage if last_month_wage is not None else monthly_wage, 2)
    n_plus_1_amount = round(n_amount + notice_pay, 2)
    two_n_amount = round(n_amount * 2.0, 2)

    # Unused annual leave extra 200% (since 100% is already in normal monthly salary)
    daily_wage = round(monthly_wage / 21.75, 2)
    unused_leave_extra = round(unused_leave_days * daily_wage * 2.0, 2) if unused_leave_days > 0 else 0.0

    return {
        "tenure": {"years": years, "months": months, "days": days},
        "raw_n": raw_n,
        "monthly_wage_12m_avg": round(monthly_wage, 2),
        "local_avg_wage": round(local_avg_wage, 2) if local_avg_wage is not None else None,
        "triple_local_avg": triple_avg,
        "dual_cap_triggered": cap_triggered,
        "effective_base": round(cap_base, 2),
        "effective_n": effective_n,
        "severance_N": n_amount,
        "notice_pay_1m": notice_pay,
        "severance_N_plus_1": n_plus_1_amount,
        "illegal_termination_2N": two_n_amount,
        "unused_annual_leave_days": unused_leave_days,
        "daily_wage_21_75": daily_wage,
        "unused_leave_extra_200pct": unused_leave_extra,
        "notes": [
            "折算规则依据《劳动合同法》第47条（满6个月按1年、不满6个月按0.5年）。",
            "如涉及2008年1月1日前入职分段计算、或当地对2N封顶/代通知金基数有特殊司法口径，须经劳动法律师按当地口径复核。",
            "未休年休假折算按日工资(月薪÷21.75)的200%额外支付估算（含正常出勤工资合计300%）。",
        ],
    }


def format_markdown(res: dict) -> str:
    t = res["tenure"]
    cap_txt = (
        f"是（月薪超过当地社平 3 倍 ¥{res['triple_local_avg']:,.2f}，基数按 3 倍封顶且年限封顶 12 年 → 有效 N={res['effective_n']}）"
        if res["dual_cap_triggered"]
        else f"否（有效基数 ¥{res['effective_base']:,.2f}，有效 N={res['effective_n']}）"
    )
    lines = [
        "### 劳动解除经济补偿／赔偿金测算结果（`[需核实——在主张或支付前咨询劳动法律师]`）",
        "",
        f"- **核算工龄**：{t['years']} 年 {t['months']} 个月 {t['days']} 天 → 原始折算系数 `N = {res['raw_n']}`",
        f"- **双封顶触发**：{cap_txt}",
        f"- **经济补偿（N）**：¥{res['severance_N']:,.2f}",
        f"- **含代通知金（N+1）**：¥{res['severance_N_plus_1']:,.2f}（代通知金按 ¥{res['notice_pay_1m']:,.2f} 计）",
        f"- **违法解除赔偿金（2N）**：¥{res['illegal_termination_2N']:,.2f}",
    ]
    if res["unused_annual_leave_days"] > 0:
        lines.append(
            f"- **未休年休假额外折算（{res['unused_annual_leave_days']} 天 × 日薪 ¥{res['daily_wage_21_75']:,.2f} × 200%）**：¥{res['unused_leave_extra_200pct']:,.2f}"
        )
    lines.append("")
    lines.append("**口径提示**：")
    for note in res["notes"]:
        lines.append(f"- {note}")
    return "\n".join(lines)


def main() -> int:
    parser = argparse.ArgumentParser(description="Calculate China labor severance (N / N+1 / 2N) deterministically.")
    parser.add_argument("--monthly-wage", type=float, required=True, help="12-month average gross monthly wage (CNY)")
    parser.add_argument("--local-avg-wage", type=float, default=None, help="Local previous-year average monthly wage (CNY)")
    parser.add_argument("--start-date", type=str, default=None, help="Hire date YYYY-MM-DD")
    parser.add_argument("--end-date", type=str, default=None, help="Termination date YYYY-MM-DD")
    parser.add_argument("--years", type=int, default=None, help="Full years of service (if not using dates)")
    parser.add_argument("--months", type=int, default=0, help="Additional months of service (if not using dates)")
    parser.add_argument("--last-month-wage", type=float, default=None, help="Last month wage for +1 notice pay (optional)")
    parser.add_argument("--unused-leave-days", type=float, default=0.0, help="Unused statutory annual leave days")
    parser.add_argument("--json", action="store_true", help="Output JSON")
    args = parser.parse_args()

    if args.start_date and args.end_date:
        s = date.fromisoformat(args.start_date)
        e = date.fromisoformat(args.end_date)
        years, months, days = calc_months_between(s, e)
    elif args.years is not None:
        years, months, days = args.years, args.months, 0
    else:
        parser.error("Provide either (--start-date and --end-date) OR --years.")

    res = compute_severance(
        monthly_wage=args.monthly_wage,
        local_avg_wage=args.local_avg_wage,
        years=years,
        months=months,
        days=days,
        last_month_wage=args.last_month_wage,
        unused_leave_days=args.unused_leave_days,
    )
    if args.json:
        print(json.dumps(res, ensure_ascii=False, indent=2))
    else:
        print(format_markdown(res))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
