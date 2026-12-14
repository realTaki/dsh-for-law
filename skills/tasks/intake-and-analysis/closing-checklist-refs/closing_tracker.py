#!/usr/bin/env python3
"""Deterministic closing checklist & critical-path analyzer.

Reads a JSON or CSV closing checklist and computes:
- Days to target close
- Status counts (completed / in_progress / not_started)
- Critical-path risk items: blocking items where (due - as_of).days < est_days or overdue
- Grouped Markdown status report tables or structured JSON
"""

from __future__ import annotations

import argparse
import csv
import json
from datetime import date
from pathlib import Path
from typing import Any

DONE_STATUSES = {"done", "completed", "complete", "已完成", "完成", "已满足", "已豁免", "waived"}
NOT_STARTED_STATUSES = {"not_started", "todo", "pending", "未开始", "待启动"}


def parse_iso_date(raw: str) -> date:
    try:
        return date.fromisoformat(raw.strip())
    except ValueError as exc:
        raise ValueError(f"日期格式错误（需 YYYY-MM-DD）：{raw!r}") from exc


def parse_bool(val: Any) -> bool:
    if isinstance(val, bool):
        return val
    return str(val).strip().lower() in {"1", "true", "yes", "y", "是", "阻塞", "阻碍"}


def normalize_state(status_text: str) -> str:
    s = status_text.strip().lower()
    if s in DONE_STATUSES or any(k in status_text for k in ("已完成", "已满足", "已取得", "已豁免")):
        return "completed"
    if s in NOT_STARTED_STATUSES or "未开始" in status_text:
        return "not_started"
    return "in_progress"


def load_checklist(path: Path) -> tuple[dict[str, Any], list[dict[str, Any]]]:
    text = path.read_text(encoding="utf-8")
    if path.suffix.lower() == ".json":
        data = json.loads(text)
        if isinstance(data, dict):
            items = list(data.get("items", []))
            if not items:
                items = list(data.get("conditions_precedent", [])) + list(data.get("closing_deliverables", []))
            meta = {
                "deal_code": data.get("deal_code", "未命名交易"),
                "target_close": data.get("target_close", ""),
            }
            return meta, items
        if isinstance(data, list):
            return {"deal_code": path.stem, "target_close": ""}, data
        raise ValueError("JSON 检查表格式不支持")
    if path.suffix.lower() == ".csv":
        return {"deal_code": path.stem, "target_close": ""}, list(csv.DictReader(text.splitlines()))
    raise ValueError(f"不支持的文件格式：{path.suffix}（请使用 .json 或 .csv）")


def analyze(meta: dict[str, Any], items: list[dict[str, Any]], as_of: date, target_close_override: str | None) -> dict[str, Any]:
    target_close_str = target_close_override or str(meta.get("target_close", "")).strip()
    days_to_close = (parse_iso_date(target_close_str) - as_of).days if target_close_str else None

    counts = {"total": 0, "completed": 0, "in_progress": 0, "not_started": 0}
    at_risk: list[dict[str, Any]] = []
    on_track: list[dict[str, Any]] = []
    completed: list[dict[str, Any]] = []
    non_blocking: list[dict[str, Any]] = []

    for idx, raw in enumerate(items, start=1):
        counts["total"] += 1
        status_text = str(raw.get("status", "未开始")).strip()
        state = normalize_state(status_text)
        counts[state] += 1

        blocking = parse_bool(raw.get("blocking", True))
        due_str = str(raw.get("due", "")).strip()
        days_to_due = (parse_iso_date(due_str) - as_of).days if due_str else None
        est_days = int(raw.get("estimated_days", raw.get("est_days", 0)) or 0)

        rec = {
            "id": str(raw.get("id", f"ITEM-{idx:03d}")),
            "item": str(raw.get("item", "未命名事项")),
            "category": str(raw.get("category", "一般事项")),
            "responsible": str(raw.get("responsible", "待定")),
            "due": due_str or "未设定",
            "days_to_due": days_to_due,
            "estimated_days": est_days,
            "status": status_text,
            "state": state,
            "blocking": blocking,
            "source": str(raw.get("source", "")),
            "conditions": str(raw.get("conditions", "")),
            "risk_reason": "",
        }

        if state == "completed":
            completed.append(rec)
        elif not blocking:
            non_blocking.append(rec)
        else:
            if days_to_due is not None and days_to_due < 0:
                rec["risk_reason"] = f"已逾期 {abs(days_to_due)} 天"
                at_risk.append(rec)
            elif days_to_due is not None and est_days > 0 and days_to_due < est_days:
                rec["risk_reason"] = f"剩余 {days_to_due} 天 < 预计耗时 {est_days} 天（关键路径压缩）"
                at_risk.append(rec)
            elif days_to_due is not None and days_to_due <= 7:
                rec["risk_reason"] = f"距截止仅 {days_to_due} 天"
                at_risk.append(rec)
            else:
                on_track.append(rec)

    sort_key = lambda r: (999999 if r["days_to_due"] is None else r["days_to_due"], r["id"])
    at_risk.sort(key=sort_key)
    on_track.sort(key=sort_key)

    return {
        "deal_code": meta.get("deal_code", "未命名交易"),
        "as_of": as_of.isoformat(),
        "target_close": target_close_str or "未设定",
        "days_to_close": days_to_close,
        "counts": counts,
        "at_risk": at_risk,
        "on_track": on_track,
        "completed": completed,
        "non_blocking": non_blocking,
    }


def render_markdown(res: dict[str, Any]) -> str:
    c = res["counts"]
    pct = (c["completed"] / c["total"] * 100.0) if c["total"] else 0.0
    close_part = f"{res['target_close']}（距今 {res['days_to_close']} 天）" if res["days_to_close"] is not None else res["target_close"]

    lines = [
        f"### 交割检查表关键路径测算 — {res['deal_code']}（基准日：{res['as_of']}）",
        "",
        f"- **目标交割日**：{close_part}",
        f"- **进度统计**：总计 {c['total']} 项 — 已完成 {c['completed']}（{pct:.1f}%）、进行中 {c['in_progress']}、未开始 {c['not_started']}；🔴 风险阻碍 {len(res['at_risk'])} 项 / 🟡 在轨阻碍 {len(res['on_track'])} 项 / 非阻碍 {len(res['non_blocking'])} 项",
        "",
        "#### 🔴 阻碍且有风险",
    ]
    if res["at_risk"]:
        lines.append("| ID | 交割事项 | 负责人 | 截止日 | 预计耗时 | 距截止(天) | 风险原因 | 状态 |")
        lines.append("|---|---|---|---|---:|---:|---|---|")
        for r in res["at_risk"]:
            d_str = "—" if r["days_to_due"] is None else f"**{r['days_to_due']}**"
            lines.append(
                f"| {r['id']} | {r['item']} | {r['responsible']} | {r['due']} | "
                f"{r['estimated_days']}天 | {d_str} | {r['risk_reason']} | {r['status']} |"
            )
    else:
        lines.append("无。")

    lines.extend(["", "#### 🟡 阻碍、目前在轨"])
    if res["on_track"]:
        lines.append("| ID | 交割事项 | 负责人 | 截止日 | 预计耗时 | 距截止(天) | 状态 |")
        lines.append("|---|---|---|---|---:|---:|---|")
        for r in res["on_track"]:
            d_str = "—" if r["days_to_due"] is None else str(r["days_to_due"])
            lines.append(
                f"| {r['id']} | {r['item']} | {r['responsible']} | {r['due']} | "
                f"{r['estimated_days']}天 | {d_str} | {r['status']} |"
            )
    else:
        lines.append("无。")

    lines.append("")
    lines.append(f"- **✅ 已完成**：{len(res['completed'])} 项；**非阻碍（交割后/信息性）**：{len(res['non_blocking'])} 项。")
    return "\n".join(lines)


def main() -> int:
    parser = argparse.ArgumentParser(description="Deterministic closing checklist critical-path tracker.")
    parser.add_argument("checklist", help="Path to closing checklist (.json or .csv)")
    parser.add_argument("--as-of", default=date.today().isoformat(), help="Reference date YYYY-MM-DD (default: today)")
    parser.add_argument("--target-close", help="Override target close date YYYY-MM-DD")
    parser.add_argument("--json", action="store_true", help="Output structured JSON")
    args = parser.parse_args()

    meta, items = load_checklist(Path(args.checklist))
    res = analyze(meta, items, parse_iso_date(args.as_of), args.target_close)
    if args.json:
        print(json.dumps(res, ensure_ascii=False, indent=2))
    else:
        print(render_markdown(res))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
