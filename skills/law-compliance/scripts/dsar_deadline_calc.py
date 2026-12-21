#!/usr/bin/env python3
"""Deterministic DSAR (Data Subject Access/Deletion Request) deadline & escalation checker.

Supports:
- cn-pipl: 15 working days (excluding Sat/Sun; note to double-check China statutory holidays)
- eu-gdpr: 1 calendar month (+ optional 2-month complex-request extension)
- custom:  custom calendar or working days SLA

Also evaluates mandatory escalation flags (litigation hold conflict, opposing counsel/journalist,
regulator CC, unusually broad scope, B2B processor pass-through).
"""

from __future__ import annotations

import argparse
import calendar
import json
from datetime import date, timedelta
from typing import Any


def parse_iso_date(raw: str) -> date:
    try:
        return date.fromisoformat(raw.strip())
    except ValueError as exc:
        raise ValueError(f"日期格式错误（需 YYYY-MM-DD）：{raw!r}") from exc


def add_working_days(start: date, n: int) -> date:
    cur = start
    added = 0
    while added < n:
        cur += timedelta(days=1)
        if cur.weekday() < 5:
            added += 1
    return cur


def add_calendar_months(start: date, months: int) -> date:
    ym = start.year * 12 + (start.month - 1) + months
    y, m0 = divmod(ym, 12)
    m = m0 + 1
    return date(y, m, min(start.day, calendar.monthrange(y, m)[1]))


def compute_dsar(
    received: date,
    regime: str,
    as_of: date,
    internal_sla_days: int | None,
    flags: dict[str, bool],
) -> dict[str, Any]:
    ack_target = add_working_days(received, 3)

    if regime == "cn-pipl":
        statutory_due = add_working_days(received, 15)
        extension_max = None
        regime_label = "中国《个人信息保护法》及实践（15 个工作日，法定节假日须另核）"
        extension_note = "中国法未设统一 2 个月延期规则；如遇复杂情况须提前说明并核验最新行业/地方细则"
    elif regime == "eu-gdpr":
        statutory_due = add_calendar_months(received, 1)
        extension_max = add_calendar_months(received, 3)
        regime_label = "欧盟 GDPR 第 12(3) 条（1 个自然月，复杂情形可依法延长最多 2 个月）"
        extension_note = f"如需延期，必须在初始截止日 {statutory_due.isoformat()} 之前提前书面通知主体；最长延至 {extension_max.isoformat()}"
    else:
        statutory_due = received + timedelta(days=30)
        extension_max = None
        regime_label = "自定义／其他法域（按 30 自然日占位，须核验适用法域实时规定）"
        extension_note = "请按适用法域核验法定延期机制"

    effective_due = statutory_due
    sla_note = "沿用法定期限"
    if internal_sla_days is not None and internal_sla_days > 0:
        sla_due = received + timedelta(days=internal_sla_days)
        if sla_due < statutory_due:
            effective_due = sla_due
            sla_note = f"内部 SLA（{internal_sla_days} 自然日 → {sla_due.isoformat()}）严于法定期限，按内部 SLA 倒排"
        else:
            sla_note = f"内部 SLA（{internal_sla_days} 天）不严于法定期限，按法定期限执行"

    days_to_ack = (ack_target - as_of).days
    days_to_due = (effective_due - as_of).days

    escalations: list[str] = []
    if flags.get("litigation_hold"):
        escalations.append("🔴 命中活跃诉讼保全：如属删除请求，立即冻结删除并升级执业律师决策（删除权与保全义务冲突）")
    if flags.get("opposing_counsel"):
        escalations.append("🔴 申请人疑似原告、对方律师或记者：立即升级法务负责人")
    if flags.get("regulator_cc"):
        escalations.append("🔴 来函抄送或提及监管机关：立即升级法务负责人与合规团队")
    if flags.get("broad_scope"):
        escalations.append("🟠 请求范围异常宽泛（如索要全部内部沟通）：升级律师界定检索边界与豁免")
    if flags.get("b2b_processor"):
        escalations.append("🟠 B2B 受托处理者场景：核查 DPA，确认是否应转发给客户（个人信息处理者）而非直接回复终端用户")

    return {
        "regime": regime,
        "regime_label": regime_label,
        "received_date": received.isoformat(),
        "as_of": as_of.isoformat(),
        "clock_start_rule": "默认自收到请求日起算，不因身份核验未完成而默示中止时限",
        "ack_letter_target": ack_target.isoformat(),
        "days_to_ack": days_to_ack,
        "statutory_due": statutory_due.isoformat(),
        "effective_due": effective_due.isoformat(),
        "days_to_due": days_to_due,
        "sla_note": sla_note,
        "extension_max": extension_max.isoformat() if extension_max else None,
        "extension_note": extension_note,
        "escalations": escalations,
    }


def render_markdown(res: dict[str, Any]) -> str:
    ack_status = f"剩余 {res['days_to_ack']} 天" if res["days_to_ack"] >= 0 else f"已逾期 {abs(res['days_to_ack'])} 天"
    due_status = f"剩余 {res['days_to_due']} 天" if res["days_to_due"] >= 0 else f"已逾期 {abs(res['days_to_due'])} 天"
    lines = [
        f"### DSAR 期限与升级红旗确定性核查（基准日：{res['as_of']}）",
        "",
        f"- **适用制度**：{res['regime_label']}",
        f"- **起算规则**：{res['clock_start_rule']}",
        f"- **两份函件时间轴**：收到日 `{res['received_date']}` → 第 1 份确认函建议截止 `{res['ack_letter_target']}`（{ack_status}） → 第 2 份实质回复截止 `{res['effective_due']}`（{due_status}；法定底线 `{res['statutory_due']}`）",
        f"- **SLA 与延期说明**：{res['sla_note']}；{res['extension_note']}",
        "",
        "**升级红旗扫描**：",
    ]
    if res["escalations"]:
        for e in res["escalations"]:
            lines.append(f"- {e}")
    else:
        lines.append("- 未触发预设高危升级红旗（仍须经律师审核两份函件后再发送）。")
    return "\n".join(lines)


def main() -> int:
    parser = argparse.ArgumentParser(description="Deterministic DSAR deadline and escalation checker.")
    parser.add_argument("--received", required=True, help="Request received date YYYY-MM-DD")
    parser.add_argument("--regime", default="cn-pipl", choices=["cn-pipl", "eu-gdpr", "custom"], help="Legal regime")
    parser.add_argument("--as-of", default=date.today().isoformat(), help="Reference date YYYY-MM-DD")
    parser.add_argument("--internal-sla-days", type=int, default=None, help="Optional stricter internal SLA in calendar days")
    parser.add_argument("--litigation-hold", action="store_true", help="Flag active litigation hold covering subject data")
    parser.add_argument("--opposing-counsel", action="store_true", help="Flag requester as plaintiff/opposing counsel/journalist")
    parser.add_argument("--regulator-cc", action="store_true", help="Flag regulator CC or mention")
    parser.add_argument("--broad-scope", action="store_true", help="Flag unusually broad request scope")
    parser.add_argument("--b2b-processor", action="store_true", help="Flag B2B processor scenario (check DPA pass-through)")
    parser.add_argument("--json", action="store_true", help="Output JSON")
    args = parser.parse_args()

    res = compute_dsar(
        received=parse_iso_date(args.received),
        regime=args.regime,
        as_of=parse_iso_date(args.as_of),
        internal_sla_days=args.internal_sla_days,
        flags={
            "litigation_hold": args.litigation_hold,
            "opposing_counsel": args.opposing_counsel,
            "regulator_cc": args.regulator_cc,
            "broad_scope": args.broad_scope,
            "b2b_processor": args.b2b_processor,
        },
    )
    if args.json:
        print(json.dumps(res, ensure_ascii=False, indent=2))
    else:
        print(render_markdown(res))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
