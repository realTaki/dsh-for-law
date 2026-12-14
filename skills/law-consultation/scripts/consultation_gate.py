#!/usr/bin/env python3
"""Deterministic delivery gate for law-consultation specialist reports.

Validates a drafted Markdown report before presenting it to the user:
1. No leftover unreplaced placeholders ([YYYY-MM-DD], [岗位／员工代号], [发函方名称], TBD, TODO, etc.)
2. No leaked external platform paths or slash commands (~/.claude/plugins/, /employment-legal:, /litigation-legal:, {baseDir})
3. Mode-specific structural completeness and guardrail checks:
   - labor: checks bottom line, high-risk flags table, jurisdiction rules, severance comparison, checklist + lawyer gate if recommending termination
   - demand: checks non-legal-opinion banner, summary, cross-check, merits & rating, 4 options, deadlines, immediate actions
   - litigation: checks basic info/jurisdiction, claims analysis, dispute focuses, 6-column evidence map, response strategy, risk & next steps
"""

from __future__ import annotations

import argparse
import re
import sys
from pathlib import Path

PLACEHOLDER_PATTERNS = [
    r"\[YYYY-MM-DD\]",
    r"\[岗位[／/]员工代号\]",
    r"\[发函方名称\]",
    r"\[案件简称\]",
    r"\[省[／/]直辖市",
    r"\[法院案号",
    r"\[要件\s*1\]",
    r"\[具体请求\]",
    r"\[姓名\]",
    r"\b(?:TBD|TODO|FIXME)\b",
]

LEAKED_EXTERNAL_PATTERNS = [
    r"~/.claude/plugins/",
    r"\{baseDir\}",
    r"(?<![A-Za-z0-9_.-])/(?:employment-legal|litigation-legal|matter-intake|demand-intake|legal-hold)(?![A-Za-z0-9_.-])",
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

    if mode == "labor":
        required = [
            ("底线结论", r"^##\s+一、\s*底线结论"),
            ("高风险标记扫描表", r"^##\s+二、\s*高风险标记扫描表"),
            ("管辖地特定要求", r"^##\s+三、\s*管辖地特定要求"),
            ("经济补偿／赔偿金测算", r"^##\s+四、\s*经济补偿"),
            ("解除当日检查清单", r"^##\s+六、\s*解除当日"),
        ]
        for label, rx in required:
            if not re.search(rx, visible, re.M):
                errors.append(f"劳动解除报告缺少必要章节：{label}")

        if "可以继续" in visible or "可以直接解除" in visible:
            if "执业律师" not in visible and "法务负责人" not in visible:
                errors.append("报告包含“可以继续／直接解除”表述但缺少执业律师／法务负责人复核关口提示")

    elif mode == "demand":
        required = [
            ("来函概要", r"^##\s+一、\s*来函概要"),
            ("关联案件与合同交叉核查", r"^##\s+二、\s*关联案件"),
            ("实质理由评估与分流评级", r"^##\s+三、\s*实质理由评估"),
            ("四档回复方案对比", r"^##\s+四、\s*四档回复方案"),
            ("关键期限分流", r"^##\s+五、\s*关键期限分流"),
            ("即时行动清单", r"^##\s+六、\s*即时行动清单"),
        ]
        for label, rx in required:
            if not re.search(rx, visible, re.M):
                errors.append(f"来函分流备忘录缺少必要章节：{label}")

        if "并非正式法律意见" not in visible[:800] and "非正式法律意见" not in visible[:800]:
            warnings.append("顶部建议保留“用于分流判断，并非正式法律意见”边界提示")

    elif mode == "litigation":
        required = [
            ("案件基本信息与程序先决审查", r"^##\s+一、\s*案件基本信息"),
            ("原告诉讼请求与证据链拆解", r"^##\s+二、\s*原告诉讼请求"),
            ("争议焦点提炼", r"^##\s+三、\s*争议焦点提炼"),
            ("要件事实与证据作战地图", r"^##\s+四、\s*要件事实与证据作战地图"),
            ("系统化应诉策略方案", r"^##\s+五、\s*系统化应诉策略方案"),
            ("风险评估与下一步", r"^##\s+六、\s*风险评估"),
        ]
        for label, rx in required:
            if not re.search(rx, visible, re.M):
                errors.append(f"应诉策略报告缺少必要章节：{label}")

        if "补强方案" not in visible or "举证责任方" not in visible:
            warnings.append("应诉策略报告应包含完整的六列“要件—待证事实—举证责任方—优选证据—对方反驳点—补强方案”作战表")

    return errors, warnings


def main() -> int:
    parser = argparse.ArgumentParser(description="Validate a law-consultation specialist Markdown report before delivery.")
    parser.add_argument("path", help="Path to the drafted Markdown report")
    parser.add_argument("--mode", required=True, choices=["labor", "demand", "litigation"], help="Consultation report type")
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

    print(f"PASS: {p.name} passed `{args.mode}` consultation delivery gate.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
