#!/usr/bin/env python3
"""Deterministic legal hold portfolio tracker.

Scans a JSON or CSV legal hold register against an as-of date and flags:
- 🔴 Refresh overdue (next_refresh < as_of)
- 🔴 Active matter with no legal hold issued
- 🔴 Departed custodians without IT archive freeze
- 🟠 Refresh due within 30 days
- 🟡 Closed matter with hold still active (review for release)
"""

from __future__ import annotations

import argparse
import calendar
import csv
import json
from datetime import date
from pathlib import Path
from typing import Any


def parse_iso_date(raw: str) -> date:
    try:
        return date.fromisoformat(raw.strip())
    except ValueError as exc:
        raise ValueError(f"日期格式错误（需 YYYY-MM-DD）：{raw!r}") from exc


def add_months(d: date, months: int) -> date:
    ym = d.year * 12 + (d.month - 1) + months
    y, m0 = divmod(ym, 12)
    m = m0 + 1
    return date(y, m, min(d.day, calendar.monthrange(y, m)[1]))


def load_register(path: Path) -> list[dict[str, Any]]:
    text = path.read_text(encoding="utf-8")
    if path.suffix.lower() == ".json":
        data = json.loads(text)
        if not isinstance(data, list):
            raise ValueError("JSON 保全台账顶层须为数组")
        return data
    if path.suffix.lower() == ".csv":
        return list(csv.DictReader(text.splitlines()))
    raise ValueError(f"不支持的文件格式：{path.suffix}（请使用 .json 或 .csv）")


def analyze(records: list[dict[str, Any]], as_of: date) -> dict[str, Any]:
    overdue: list[dict[str, Any]] = []
    due_soon: list[dict[str, Any]] = []
    missing_hold: list[dict[str, Any]] = []
    closed_still_active: list[dict[str, Any]] = []
    departed_unfrozen: list[dict[str, Any]] = []
    active_holds: list[dict[str, Any]] = []

    for r in records:
        matter = str(r.get("matter", r.get("case", "未命名案件"))).strip()
        matter_status = str(r.get("matter_status", "active")).strip().lower()
        hold_status = str(r.get("hold_status", "active")).strip().lower()
        issued = str(r.get("issued_date", "")).strip()
        last_refresh = str(r.get("last_refresh_date", issued)).strip()
        next_refresh_raw = str(r.get("next_refresh_date", "")).strip()
        custodians = int(r.get("custodian_count", 0) or 0)
        unfrozen = int(r.get("departed_unfrozen", 0) or 0)

        is_matter_closed = matter_status in {"closed", "ended", "已结案", "终结"}
        is_hold_active = hold_status in {"active", "活跃", "生效"}
        is_hold_none = hold_status in {"none", "unissued", "未发出", ""}

        next_refresh = None
        days_to_refresh = None
        if is_hold_active:
            if next_refresh_raw:
                next_refresh = parse_iso_date(next_refresh_raw)
            elif last_refresh:
                next_refresh = add_months(parse_iso_date(last_refresh), 6)
            if next_refresh:
                days_to_refresh = (next_refresh - as_of).days

        entry = {
            "matter": matter,
            "matter_status": "已结案" if is_matter_closed else "活跃",
            "hold_status": "活跃" if is_hold_active else ("未发出" if is_hold_none else hold_status),
            "issued_date": issued or "—",
            "last_refresh_date": last_refresh or "—",
            "next_refresh_date": next_refresh.isoformat() if next_refresh else "—",
            "days_to_refresh": days_to_refresh,
            "custodian_count": custodians,
            "departed_unfrozen": unfrozen,
            "alerts": [],
        }

        if not is_matter_closed and is_hold_none:
            entry["alerts"].append("🔴 活跃案件未发出证据保全")
            missing_hold.append(entry)
        if is_matter_closed and is_hold_active:
            entry["alerts"].append("🟡 案件已结案但保全仍活跃（核实彻底终结后评估解除）")
            closed_still_active.append(entry)
        if is_hold_active and unfrozen > 0:
            entry["alerts"].append(f"🔴 有 {unfrozen} 名已离职保管人未完成 IT 归档封存")
            departed_unfrozen.append(entry)
        if is_hold_active and days_to_refresh is not None:
            if days_to_refresh < 0:
                entry["alerts"].append(f"🔴 定期刷新已逾期 {abs(days_to_refresh)} 天")
                overdue.append(entry)
            elif days_to_refresh <= 30:
                entry["alerts"].append(f"🟠 {days_to_refresh} 天内需执行定期刷新")
                due_soon.append(entry)

        if is_hold_active:
            active_holds.append(entry)

    return {
        "as_of": as_of.isoformat(),
        "total_matters": len(records),
        "active_holds": active_holds,
        "overdue": overdue,
        "due_soon": due_soon,
        "missing_hold": missing_hold,
        "closed_still_active": closed_still_active,
        "departed_unfrozen": departed_unfrozen,
    }


def render_markdown(res: dict[str, Any]) -> str:
    lines = [
        f"### 证据保全组合状态报告（基准日：{res['as_of']}）",
        "",
        "| 案件 | 发出日期 | 最后刷新 | 下次刷新 | 保管人数 | 案件状态 | 预警提示 |",
        "|---|---|---|---|---:|---|---|",
    ]
    for h in res["active_holds"]:
        alert_text = "；".join(h["alerts"]) if h["alerts"] else "🟢 正常"
        lines.append(
            f"| {h['matter']} | {h['issued_date']} | {h['last_refresh_date']} | {h['next_refresh_date']} | "
            f"{h['custodian_count']} | {h['matter_status']} | {alert_text} |"
        )
    if not res["active_holds"]:
        lines.append("| — | — | — | — | 0 | — | 当前无活跃证据保全 |")

    lines.extend(
        [
            "",
            "**⚠️ 重点关注汇总**：",
            f"- **刷新逾期**：{len(res['overdue'])} 项" + (f"（{'、'.join(x['matter'] for x in res['overdue'])}）" if res["overdue"] else ""),
            f"- **30 天内需刷新**：{len(res['due_soon'])} 项" + (f"（{'、'.join(x['matter'] for x in res['due_soon'])}）" if res["due_soon"] else ""),
            f"- **活跃案件保全未发出**：{len(res['missing_hold'])} 项" + (f"（{'、'.join(x['matter'] for x in res['missing_hold'])}）" if res["missing_hold"] else ""),
            f"- **离职保管人未完成 IT 封存**：{len(res['departed_unfrozen'])} 项" + (f"（{'、'.join(x['matter'] for x in res['departed_unfrozen'])}）" if res["departed_unfrozen"] else ""),
            f"- **已结案但保全仍活跃（考虑解除）**：{len(res['closed_still_active'])} 项" + (f"（{'、'.join(x['matter'] for x in res['closed_still_active'])}）" if res["closed_still_active"] else ""),
        ]
    )
    return "\n".join(lines)


def main() -> int:
    parser = argparse.ArgumentParser(description="Deterministic legal hold portfolio status tracker.")
    parser.add_argument("register", help="Path to JSON or CSV legal hold register")
    parser.add_argument("--as-of", default=date.today().isoformat(), help="Reference date YYYY-MM-DD")
    parser.add_argument("--json", action="store_true", help="Output JSON")
    args = parser.parse_args()

    res = analyze(load_register(Path(args.register)), parse_iso_date(args.as_of))
    if args.json:
        print(json.dumps(res, ensure_ascii=False, indent=2))
    else:
        print(render_markdown(res))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
