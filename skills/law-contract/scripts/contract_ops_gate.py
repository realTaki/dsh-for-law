#!/usr/bin/env python3
"""Deterministic delivery gate for law-contract operational reports.

Validates a drafted Markdown deliverable before presenting it to the user:
1. No leftover unreplaced placeholders ([YYYY-MM-DD], [对方当事人], [姓名], [协议标题], TBD, TODO, etc.)
2. No leaked external platform paths or slash commands (~/.claude/plugins/, {baseDir}, /commercial-legal, /corporate-legal, etc.)
3. Mode-specific structural completeness and legal guardrail checks:
   - renewal: checks overview, upcoming windows, action items, and non-lawyer action gate
   - escalation: checks routing header, issue/risk, verbatim contract quote, playbook stance, options, and do-not-auto-send boundary
   - schedule: checks definition, schedule body, edge-case table, internal consent overlay, and privilege/confidentiality boundary warning
"""

from __future__ import annotations

import argparse
import re
import sys
from pathlib import Path

PLACEHOLDER_PATTERNS = [
    r"\[YYYY-MM-DD\]",
    r"\[对方当事人\]",
    r"\[协议名称\]",
    r"\[协议标题\]",
    r"\[清单编号\]",
    r"\[姓名\]",
    r"\[¥金额\]",
    r"\b(?:TBD|TODO|FIXME)\b",
]

LEAKED_EXTERNAL_PATTERNS = [
    r"~/.claude/plugins/",
    r"\{baseDir\}",
    r"(?<![A-Za-z0-9_.-])/(?:commercial-legal|corporate-legal|renewal-tracker|escalation-flagger|material-contract-schedule)(?![A-Za-z0-9_.-])",
    r"\bCLAUDE\.md\b",
    r"npx\s+clawhub\s+install",
]


def check_report(text: str, mode: str) -> tuple[list[str], list[str]]:
    errors: list[str] = []
    warnings: list[str] = []

    visible = re.sub(r"<!--.*?-->", "", text, flags=re.S)

    for pat in PLACEHOLDER_PATTERNS:
        m = re.search(pat, visible)
        if m:
            errors.append(f"残留未替换占位符：`{m.group(0)}`")

    for pat in LEAKED_EXTERNAL_PATTERNS:
        m = re.search(pat, visible)
        if m:
            errors.append(f"残留外部平台死路径或无效斜杠命令：`{m.group(0)}`")

    if mode == "renewal":
        required = [
            ("预警概览", r"^##\s+一、\s*预警概览"),
            ("即将到来的取消窗口明细", r"^##\s+二、\s*即将到来的取消窗口明细"),
            ("建议操作与执行关口", r"^##\s+四、\s*建议操作与执行关口"),
        ]
        for label, rx in required:
            if not re.search(rx, visible, re.M):
                errors.append(f"续约预警报告缺少必要章节：{label}")

        if "执业律师" not in visible and "法务负责人" not in visible:
            warnings.append("建议保留非执业律师执行发函／续约前的法务复核关口提示")

    elif mode == "escalation":
        required = [
            ("上报路由信息", r"^##\s+一、\s*上报路由信息"),
            ("问题与实际风险定性", r"^##\s+二、\s*问题与实际风险定性"),
            ("合同原文精确引用", r"^##\s+三、\s*合同原文精确引用"),
            ("审查指引立场与上报依据", r"^##\s+四、\s*审查指引立场与上报依据"),
            ("决策选项与建议", r"^##\s+五、\s*决策选项与建议"),
        ]
        for label, rx in required:
            if not re.search(rx, visible, re.M):
                errors.append(f"红线上报说明缺少必要章节：{label}")

        if "法务领导层" in visible:
            warnings.append("审批人不应泛称“法务领导层”，请指明具体审批人或明确角色")
        if "不自动" not in visible and "手动发送" not in visible and "审阅后发送" not in visible:
            warnings.append("建议明示本说明仅为草案，须由律师审阅后手动发送")

    elif mode == "schedule":
        required = [
            ("重大合同定义与适用口径", r"^##\s+一、\s*重大合同定义与适用口径"),
            ("重大合同对外交付正文", r"^##\s+二、\s*清单\s*3\."),
            ("边界情形人工复核清单", r"^##\s+三、\s*边界情形人工复核清单"),
            ("内部同意事项追踪叠加层", r"^##\s+四、\s*内部同意事项追踪叠加层"),
        ]
        for label, rx in required:
            if not re.search(rx, visible, re.M):
                errors.append(f"重大合同披露清单缺少必要章节：{label}")

        if "特权" not in visible and "删除内部" not in visible and "移除" not in visible:
            errors.append("重大合同清单缺少“对外交付前必须剥离内部注释与同意事项叠加层”的特权／保密边界警示")

    elif mode == "vendor-ai":
        required = [
            ("服务概况与四维风险总览", r"^##\s+一、\s*服务概况"),
            ("训练数据风险与修订建议", r"^##\s+二、\s*训练数据风险"),
            ("责任分配风险与修订建议", r"^##\s+三、\s*责任分配风险"),
            ("模型变更通知风险与修订建议", r"^##\s+四、\s*模型变更通知风险"),
            ("合规义务向下传导核查", r"^##\s+五、\s*合规义务向下传导"),
            ("红线标记与升级路由", r"^##\s+七、\s*红线标记"),
        ]
        for label, rx in required:
            if not re.search(rx, visible, re.M):
                errors.append(f"AI 供应商审查备忘录缺少必要章节：{label}")

        if "算法备案" not in visible:
            warnings.append("建议核查供应商是否完成算法备案与安全评估（不替代官方渠道真实性核验）")

    return errors, warnings


def main() -> int:
    parser = argparse.ArgumentParser(description="Validate a law-contract operational Markdown deliverable.")
    parser.add_argument("path", help="Path to the drafted Markdown deliverable")
    parser.add_argument("--mode", required=True, choices=["renewal", "escalation", "schedule", "vendor-ai"], help="Deliverable type")
    args = parser.parse_args()

    p = Path(args.path)
    if not p.is_file():
        print(f"ERROR: file not found: {p}", file=sys.stderr)
        return 2

    text = p.read_text(encoding="utf-8")
    errors, warnings = check_report(text, args.mode)

    if warnings:
        print(f"WARNINGS ({len(warnings)}):")
        for w in warnings:
            print(f"  - {w}")

    if errors:
        print(f"FAIL ({len(errors)} errors):")
        for e in errors:
            print(f"  - {e}")
        return 1

    print(f"PASS: {p.name} passed `{args.mode}` contract ops delivery gate.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
