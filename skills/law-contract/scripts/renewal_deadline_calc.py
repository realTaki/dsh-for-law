#!/usr/bin/env python3
"""Deterministic contract renewal & cancellation notice deadline calculator.

Calculates:
- cancel_by_calendar = current_term_end - notice_period_days
- cancel_by_effective = cancel_by_calendar rolled back to the last preceding weekday (Fri) if Sat/Sun
- send_by_effective = cancel_by_effective - transit_buffer_days
- days_remaining = (send_by_effective - as_of).days
- urgency bucket:
    < 0       -> MISSED (已错过取消窗口)
    0..13     -> RED    (🔴 0-13天)
    14..44    -> ORANGE (🟠 14-44天)
    45..89    -> YELLOW (🟡 45-89天)
    >= 90     -> OK     (超出默认90天窗口)

Supports single-contract mode or batch register mode (JSON or CSV).
"""

from __future__ import annotations

import argparse
import csv
import json
import sys
from datetime import date, timedelta
from pathlib import Path
from typing import Any


def parse_iso_date(raw: str) -> date:
    try:
        return date.fromisoformat(raw.strip())
    except ValueError as exc:
        raise ValueError(f"日期格式错误（需 YYYY-MM-DD）：{raw!r}") from exc


def roll_back_weekend(d: date) -> tuple[date, str]:
    wd = d.weekday()  # Mon=0 .. Sat=5, Sun=6
    if wd == 5:
        eff = d - timedelta(days=1)
        return eff, f"{d.isoformat()} 为周六，已回退至上一工作日 {eff.isoformat()}（法定节假日须按管辖地另核）"
    if wd == 6:
        eff = d - timedelta(days=2)
        return eff, f"{d.isoformat()} 为周日，已回退至上一工作日 {eff.isoformat()}（法定节假日须按管辖地另核）"
    return d, "自然日为周一至周五（法定节假日须按管辖地另核）"


def classify_bucket(days_remaining: int, window_days: int) -> tuple[str, str]:
    if days_remaining < 0:
        return "MISSED", "⛔ 已错过取消窗口"
    if days_remaining <= 13:
        return "RED", "🔴 0-13天"
    if days_remaining <= 44:
        return "ORANGE", "🟠 14-44天"
    if days_remaining < window_days:
        return "YELLOW", f"🟡 45-{window_days - 1}天"
    return "OK", f"🟢 >={window_days}天（窗口外）"


def compute_record(item: dict[str, Any], as_of: date, window_days: int) -> dict[str, Any]:
    term_end = parse_iso_date(str(item["current_term_end"]))
    notice_days = int(item.get("notice_period_days", 0))
    transit_buffer = int(item.get("transit_buffer_days", 0))
    if notice_days < 0 or transit_buffer < 0:
        raise ValueError("notice_period_days 和 transit_buffer_days 不能为负数")

    cancel_cal = term_end - timedelta(days=notice_days)
    cancel_eff, roll_note = roll_back_weekend(cancel_cal)
    send_eff = cancel_eff - timedelta(days=transit_buffer)
    days_remaining = (send_eff - as_of).days
    bucket, bucket_label = classify_bucket(days_remaining, window_days)

    price_note = str(item.get("price_on_renewal", "")).strip()
    uncapped = bool(item.get("uncapped_pricing", False)) or ("无上限" in price_note) or ("uncapped" in price_note.lower())

    return {
        "counterparty": str(item.get("counterparty", "未命名相对方")),
        "agreement": str(item.get("agreement", "未命名协议")),
        "current_term_end": term_end.isoformat(),
        "notice_period_days": notice_days,
        "transit_buffer_days": transit_buffer,
        "cancel_by_calendar": cancel_cal.isoformat(),
        "cancel_by_effective": cancel_eff.isoformat(),
        "send_by_effective": send_eff.isoformat(),
        "cancel_by_roll_note": roll_note,
        "days_remaining": days_remaining,
        "bucket": bucket,
        "bucket_label": bucket_label,
        "annual_value": item.get("annual_value", ""),
        "price_on_renewal": price_note or ("无上限" if uncapped else "未注明"),
        "uncapped_pricing": uncapped,
        "business_owner": str(item.get("business_owner", "待定")),
        "notes": str(item.get("notes", "")),
        "provenance": "[脚本确定性计算 — 对照合同通知条款与法定节假日核实]",
    }


def load_register(path: Path) -> list[dict[str, Any]]:
    suffix = path.suffix.lower()
    text = path.read_text(encoding="utf-8")
    if suffix == ".json":
        data = json.loads(text)
        if not isinstance(data, list):
            raise ValueError("JSON 台账顶层必须为数组")
        return data
    if suffix == ".csv":
        return list(csv.DictReader(text.splitlines()))
    raise ValueError(f"不支持的台账格式：{suffix}（请使用 .json 或 .csv）")


def render_markdown(results: list[dict[str, Any]], as_of: date, window_days: int, missed_only: bool) -> str:
    lines = [
        f"### 合同续约取消窗口确定性测算（基准日：{as_of.isoformat()}，窗口：{window_days} 天）",
        "",
    ]
    filtered = [r for r in results if (r["bucket"] == "MISSED" if missed_only else r["bucket"] != "OK")]
    if not filtered:
        lines.append("当前筛选条件下无命中的续约预警记录。")
        return "\n".join(lines)

    filtered.sort(key=lambda r: r["days_remaining"])
    lines.append("| 紧急度 | 对方当事人 | 协议名称 | 有效发函日 (`send_by`) | 有效截止日 (`cancel_by`) | 续约日 | 距今(天) | 定价/金额 | 负责人 |")
    lines.append("|---|---|---|---|---|---|---:|---|---|")
    for r in filtered:
        val = f"¥{r['annual_value']}" if str(r["annual_value"]).strip() else "未填"
        price_flag = f"{r['price_on_renewal']}（⚠️无上限）" if r["uncapped_pricing"] and "无上限" not in r["price_on_renewal"] else r["price_on_renewal"]
        lines.append(
            f"| {r['bucket_label']} | {r['counterparty']} | {r['agreement']} | "
            f"{r['send_by_effective']} | {r['cancel_by_effective']} | {r['current_term_end']} | "
            f"{r['days_remaining']} | {val} / {price_flag} | {r['business_owner']} |"
        )

    lines.append("")
    lines.append("**日期回退与核验备注**：")
    for r in filtered:
        lines.append(
            f"- **{r['counterparty']}（{r['agreement']}）**：自然截止日 `{r['cancel_by_calendar']}` → "
            f"{r['cancel_by_roll_note']}；送达缓冲 `{r['transit_buffer_days']}` 天 → 有效发函日 `{r['send_by_effective']}`。"
        )
    return "\n".join(lines)


def main() -> int:
    parser = argparse.ArgumentParser(description="Deterministic contract auto-renewal notice deadline calculator.")
    parser.add_argument("--register", help="Path to JSON or CSV renewal register for batch calculation")
    parser.add_argument("--term-end", help="Current term end date YYYY-MM-DD (single-contract mode)")
    parser.add_argument("--notice-days", type=int, default=30, help="Advance notice period in days (default: 30)")
    parser.add_argument("--transit-buffer", type=int, default=0, help="Transit/delivery buffer days (e.g., 3-5 for courier)")
    parser.add_argument("--as-of", default=date.today().isoformat(), help="Reference date YYYY-MM-DD (default: today)")
    parser.add_argument("--window-days", type=int, default=90, help="Alert lookahead window in days (default: 90)")
    parser.add_argument("--missed-only", action="store_true", help="Only output already missed cancellation windows")
    parser.add_argument("--counterparty", default="目标相对方", help="Counterparty name (single-contract mode)")
    parser.add_argument("--agreement", default="商业协议", help="Agreement title (single-contract mode)")
    parser.add_argument("--annual-value", default="", help="Annual contract value (single-contract mode)")
    parser.add_argument("--business-owner", default="待定", help="Business owner (single-contract mode)")
    parser.add_argument("--uncapped", action="store_true", help="Mark renewal pricing as uncapped")
    parser.add_argument("--json", action="store_true", help="Output structured JSON")
    args = parser.parse_args()

    as_of = parse_iso_date(args.as_of)

    if args.register:
        raw_items = load_register(Path(args.register))
    elif args.term_end:
        raw_items = [
            {
                "counterparty": args.counterparty,
                "agreement": args.agreement,
                "current_term_end": args.term_end,
                "notice_period_days": args.notice_days,
                "transit_buffer_days": args.transit_buffer,
                "annual_value": args.annual_value,
                "business_owner": args.business_owner,
                "uncapped_pricing": args.uncapped,
            }
        ]
    else:
        parser.error("必须提供 --register <文件路径> 或 --term-end <YYYY-MM-DD>")
        return 2

    results = [compute_record(item, as_of, args.window_days) for item in raw_items]

    if args.json:
        print(json.dumps(results, ensure_ascii=False, indent=2))
    else:
        print(render_markdown(results, as_of, args.window_days, args.missed_only))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
