#!/usr/bin/env python3
"""Deterministic delivery gate for law-compliance reports (PIA / Marketing / Regulatory Gap).

Validates a drafted Markdown report before presenting it to the user:
1. No leftover unreplaced placeholders ([姓名], [YYYY-MM-DD], [功能名称], TBD, TODO, etc.)
2. No leaked external platform paths or slash commands (~/.claude/plugins/, /privacy-legal:, {baseDir}, etc.)
3. Mode-specific structural completeness and guardrail checks:
   - pia: checks 7 core sections + flags overly generic risk rows
   - marketing: checks summary, claim-by-claim analysis, substantiation table + lawyer approval gate when publishing
   - gap: checks summary table, requirement-by-requirement diff + verifies scope-exclusion / unverified banners when triggered
"""

from __future__ import annotations

import argparse
import re
import sys
from pathlib import Path

PLACEHOLDER_PATTERNS = [
    r"\[姓名\]",
    r"\[日期\]",
    r"\[YYYY-MM-DD\]",
    r"\[功能[／/]产品名称\]",
    r"\[活动[／/]素材名称\]",
    r"\[法规[／/]监管要求名称\]",
    r"\[目的\s*1\]",
    r"\[宣传原文\]",
    r"\[要求简称\]",
    r"\b(?:TBD|TODO|FIXME)\b",
]

LEAKED_EXTERNAL_PATTERNS = [
    r"~/.claude/plugins/",
    r"\{baseDir\}",
    r"/(?:privacy-legal|product-legal|regulatory-legal):[a-z0-9-]+",
    r"npx\s+clawhub\s+install",
]


def check_report(text: str, mode: str) -> tuple[list[str], list[str]]:
    errors: list[str] = []
    warnings: list[str] = []

    # Strip HTML comments before checking placeholders so template guidance comments don't false-positive
    visible = re.sub(r"<!--.*?-->", "", text, flags=re.S)

    for pat in PLACEHOLDER_PATTERNS:
        m = re.search(pat, visible)
        if m:
            errors.append(f"残留未替换占位符：`{m.group(0)}`")

    for pat in LEAKED_EXTERNAL_PATTERNS:
        m = re.search(pat, visible)
        if m:
            errors.append(f"残留外部平台死路径或无效斜杠命令：`{m.group(0)}`")

    if mode == "pia":
        required = [
            ("摘要", r"^##\s+摘要"),
            ("处理活动描述", r"^##\s+1\.\s*处理活动描述"),
            ("合法性基础", r"^##\s+2\.\s*合法性基础"),
            ("数据流转", r"^##\s+3\.\s*数据"),
            ("处理规则一致性", r"^##\s+4\.\s*个人信息处理规则.*一致性"),
            ("风险与缓解措施", r"^##\s+5\.\s*风险与缓解措施"),
            ("主体权利", r"^##\s+6\.\s*个人信息主体权利"),
            ("结论与条件", r"^##\s+7\.\s*结论"),
        ]
        for label, rx in required:
            if not re.search(rx, visible, re.M):
                errors.append(f"PIA 报告缺少必要章节：{label}")

        # Warn on overly generic single-phrase risk rows
        if re.search(r"\|\s*\d+\s*\|\s*(?:数据泄露|不遵守个保法|隐私风险)\s*\|", visible):
            warnings.append("风险表出现泛化风险词（如仅写“数据泄露”），应改写为绑定具体设计缺口的风险描述")

    elif mode == "marketing":
        required = [
            ("摘要", r"^##\s+摘要"),
            ("逐条宣传分析", r"^##\s+1\.\s*逐条宣传分析"),
            ("建议修改稿", r"^##\s+2\.\s*建议修改稿"),
            ("发布前证实清单", r"^##\s+3\.\s*发布前"),
            ("引用与标准核查说明", r"^##\s+5\.\s*引用"),
        ]
        for label, rx in required:
            if not re.search(rx, visible, re.M):
                errors.append(f"营销合规报告缺少必要章节：{label}")

        if re.search(r"可发布判断[：:]\s*\*{0,2}是(?:\*{0,2})?(?:\s|$)", visible):
            if "执业律师" not in visible and "法务负责人" not in visible:
                errors.append("报告给出“可发布：是”结论但缺少执业律师／法务负责人复核关口提示")

    elif mode == "gap":
        required = [
            ("要点摘要", r"^##\s+要点摘要"),
            ("差距总览表", r"^##\s+1\.\s*要求与制度差距总览表"),
            ("逐要求详细差异分析", r"^##\s+2\.\s*逐要求详细差异分析"),
            ("引注核验声明", r"^##\s+6\.\s*依赖前引注核验声明"),
        ]
        for label, rx in required:
            if not re.search(rx, visible, re.M):
                errors.append(f"新规差异报告缺少必要章节：{label}")

        if "范围排除" in visible or "根据用户要求被排除" in visible:
            if "范围限制" not in visible[:600]:
                errors.append("报告存在范围排除，但未在顶部页眉上方显著标注 `⚠️ 范围限制` 警告")

        if "状态未验证" in visible and "法规状态未验证" not in visible[:800]:
            warnings.append("正文标记了“状态未验证”，建议确认顶部已保留 `⚠️ 法规状态未验证` 横幅")

    return errors, warnings


def main() -> int:
    parser = argparse.ArgumentParser(description="Validate a law-compliance Markdown report before delivery.")
    parser.add_argument("path", help="Path to the drafted Markdown report")
    parser.add_argument("--mode", required=True, choices=["pia", "marketing", "gap"], help="Compliance report type")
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

    print(f"PASS: {p.name} passed `{args.mode}` compliance delivery gate.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
