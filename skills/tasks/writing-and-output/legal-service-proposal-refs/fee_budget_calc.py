#!/usr/bin/env python3
"""Deterministic legal service fee, tax, disbursement, and milestone calculator.

Reads a JSON budget spec, recomputes every line item (fixed or hourly),
validates that milestone payment percentages sum strictly to 100.00%,
and outputs a clean Markdown reconciliation table or JSON.
"""

from __future__ import annotations

import argparse
import json
import sys
from decimal import Decimal, ROUND_HALF_UP
from pathlib import Path
from typing import Any


def D(val: Any) -> Decimal:
    return Decimal(str(val))


def money(val: Decimal) -> str:
    q = val.quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)
    return f"{q:,.2f}"


def compute_budget(spec: dict[str, Any]) -> dict[str, Any]:
    currency = str(spec.get("currency", "CNY"))
    tax_rate = D(spec.get("tax_rate", 0))  # e.g., 0.06 for 6% VAT
    tax_included = bool(spec.get("tax_included", True))
    tasks_raw = spec.get("tasks", [])
    disbursements_raw = spec.get("disbursements", [])
    milestones_raw = spec.get("milestones", [])

    if not tasks_raw:
        raise ValueError("报价明细 tasks 不能为空")

    task_rows = []
    service_subtotal = Decimal("0.00")
    for idx, t in enumerate(tasks_raw, start=1):
        mode = str(t.get("mode", "fixed")).strip().lower()
        name = str(t.get("name", f"任务 {idx}"))
        role = str(t.get("role", "主办律师"))
        if mode == "hourly":
            hours = D(t["hours"])
            rate = D(t["rate"])
            if hours < 0 or rate < 0:
                raise ValueError(f"任务 {name} 工时或费率不能为负")
            sub = (hours * rate).quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)
            basis = f"计时（¥{money(rate)}/小时 × {hours}h）"
        elif mode == "fixed":
            sub = D(t["amount"]).quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)
            if sub < 0:
                raise ValueError(f"任务 {name} 金额不能为负")
            hours = Decimal("0")
            basis = "固定报价"
        else:
            raise ValueError(f"任务 {name} 的计价模式 {mode!r} 无效（仅支持 fixed 或 hourly）")

        service_subtotal += sub
        task_rows.append(
            {
                "name": name,
                "role": role,
                "mode": mode,
                "basis": basis,
                "hours": str(hours),
                "subtotal": sub,
            }
        )

    disb_rows = []
    disb_total = Decimal("0.00")
    for d in disbursements_raw:
        amt = D(d["amount"]).quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)
        if amt < 0:
            raise ValueError("第三方代垫费用不能为负")
        disb_total += amt
        disb_rows.append({"name": str(d.get("name", "第三方费用")), "amount": amt})

    if tax_included:
        tax_amount = (service_subtotal - service_subtotal / (Decimal("1") + tax_rate)).quantize(Decimal("0.01"), rounding=ROUND_HALF_UP) if tax_rate > 0 else Decimal("0.00")
        service_total = service_subtotal
    else:
        tax_amount = (service_subtotal * tax_rate).quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)
        service_total = service_subtotal + tax_amount

    grand_total = service_total + disb_total

    milestone_rows = []
    pct_sum = Decimal("0")
    if milestones_raw:
        for m in milestones_raw:
            pct = D(m["percent"])
            if pct <= 0:
                raise ValueError(f"付款节点 {m.get('name')} 比例必须大于 0")
            pct_sum += pct
            amt = (service_total * pct / Decimal("100")).quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)
            milestone_rows.append({"name": str(m.get("name", "节点")), "percent": pct, "amount": amt})
        if pct_sum != Decimal("100"):
            raise ValueError(f"付款节点比例总和为 {pct_sum}%，未严格等于 100%！")

    return {
        "project": str(spec.get("project", "法律服务项目")),
        "currency": currency,
        "tax_rate": str(tax_rate),
        "tax_included": tax_included,
        "tasks": task_rows,
        "service_subtotal": service_subtotal,
        "tax_amount": tax_amount,
        "service_total": service_total,
        "disbursements": disb_rows,
        "disbursements_total": disb_total,
        "grand_total": grand_total,
        "milestones": milestone_rows,
        "milestone_pct_sum": str(pct_sum) if milestones_raw else None,
    }


def render_markdown(res: dict[str, Any]) -> str:
    lines = [
        f"### 法律服务报价确定性复算 — {res['project']}（币种：{res['currency']}）",
        "",
        "| 阶段／任务 | 角色 | 计价依据 | 小计 |",
        "|---|---|---|---:|",
    ]
    for t in res["tasks"]:
        lines.append(f"| {t['name']} | {t['role']} | {t['basis']} | {money(t['subtotal'])} |")

    tax_label = f"含税（内含税额 {money(res['tax_amount'])}，税率 {D(res['tax_rate'])*100:.1f}%）" if res["tax_included"] else f"另计税费（{money(res['tax_amount'])}，税率 {D(res['tax_rate'])*100:.1f}%）"
    lines.extend(
        [
            "",
            f"- **律师服务费小计**：{money(res['service_subtotal'])}（{tax_label}）",
            f"- **律师服务费合计**：**{money(res['service_total'])}**",
            f"- **预估第三方代垫费用**：{money(res['disbursements_total'])}（实报实销）",
            f"- **项目预算总计（含第三方预估）**：**{money(res['grand_total'])}**",
        ]
    )

    if res["milestones"]:
        lines.extend(["", "| 付款节点 | 比例 | 对应律师费金额 |", "|---|---:|---:|"])
        for m in res["milestones"]:
            lines.append(f"| {m['name']} | {m['percent']}% | {money(m['amount'])} |")
        lines.append(f"\n> 节点比例校验：总计 **{res['milestone_pct_sum']}%**（PASS）。")
    return "\n".join(lines)


def main() -> int:
    parser = argparse.ArgumentParser(description="Deterministic legal service fee and milestone budget calculator.")
    parser.add_argument("spec", help="Path to JSON budget specification file")
    parser.add_argument("--json", action="store_true", help="Output structured JSON")
    args = parser.parse_args()

    try:
        spec = json.loads(Path(args.spec).read_text(encoding="utf-8"))
        res = compute_budget(spec)
    except Exception as exc:
        print(f"ERROR: {exc}", file=sys.stderr)
        return 1

    if args.json:
        def _ser(o: Any) -> Any:
            return str(o) if isinstance(o, Decimal) else o

        print(json.dumps(res, ensure_ascii=False, indent=2, default=_ser))
    else:
        print(render_markdown(res))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
