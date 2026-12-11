#!/usr/bin/env python3
"""Deterministic pre-scanner for Chinese marketing & advertising copy.

Scans text (from a file path or stdin) for high-risk advertising signals:
1. Absolute/superlative claim candidates (《广告法》第9条方向)
2. Comparative / disparaging claim signals
3. Implied endorsement / absolute safety / guaranteed-result signals
4. Mandatory disclosure triggers (trials, auto-renewal, testimonials, metrics)
5. High-risk regulated industry signals (medical, pharma, health food, finance, education, real estate)

Note: Deterministic regex scanning catches surface candidates so reviewers do not miss
lines; legal determination still requires context, substantiation, and live statutory lookup.
"""

from __future__ import annotations

import argparse
import json
import re
import sys
from pathlib import Path

RULE_GROUPS: list[tuple[str, str, str, list[str]]] = [
    (
        "absolute_claims",
        "绝对化／极限用语候选（需结合语境核对《广告法》第9条及执法指南）",
        "HIGH",
        [
            r"国家级|最高级|最佳|第一|唯一|顶级|极品|极致|终极|绝无仅有|史无前例|全网最[低高好强快]|行业第[一1]|销量第[一1]|领先全行业",
            r"永不(?:宕机|失效|出错|泄露|掉线)|100%|百分百|绝对(?:安全|有效|真实|准确)|零风险|零故障|零误差|始终|彻底根除",
        ],
    ),
    (
        "comparative_claims",
        "比较性／贬损竞品宣传信号（需加强审查与头对头证实）",
        "HIGH",
        [
            r"比[^，。；！？\n]{1,16}(?:快|强|好|省|低|高|安全|稳定)\s*\d*%?",
            r"吊打|碾压|秒杀|完胜|超越竞品|对手做不到|同行做不到|其他[平台产品软件]无法",
        ],
    ),
    (
        "implied_or_guarantee",
        "暗示背书／绝对安全／保本包治承诺信号",
        "HIGH",
        [
            r"银行级|军工级|央行级|国家级认证|官方唯一指定|权威认证|企业级安全",
            r"保本|保收益|稳赚不赔|无风险收益|年化收益高达|保证(?:通过|提分|录取|有效|治愈|盈利)",
            r"根治|包治|药到病除|立竿见影|无任何副作用|三天见效|无效退款",
        ],
    ),
    (
        "disclosure_triggers",
        "额外披露义务触发信号（评价／达人／非典型效果／自动续费）",
        "MEDIUM",
        [
            r"免费试用|0元[领体验试]|首月[01]元|自动续费|连续包[月季年]|默认勾选",
            r"达人推荐|网红同款|博主实测|真实好评|用户评价|客户信赖|\d+万\+?(?:家企业|用户)信赖",
            r"每周节省|效率提升\d+%|节省\d+%|案例显示|学员[^，。；\n]{0,12}(?:月入|上岸|提分)",
        ],
    ),
    (
        "regulated_industries",
        "高危特殊监管行业信号（须核查行业专项广告审查与前置审批）",
        "INFO",
        [
            r"医美|整形|门诊|医院|处方药|非处方药|医疗器械|治疗|临床",
            r"保健品|保健食品|蓝帽子|特医食品|增强免疫力|降血压|降血糖",
            r"理财|基金|信托|股票|期权|贷款|年化利率|放款|征信",
            r"考公|考研|教培|保过班|名师押题|升学率|学区房|买房送户口|升值空间",
        ],
    ),
]


def scan_text(text: str) -> dict:
    lines = text.splitlines()
    findings: list[dict] = []
    counts: dict[str, int] = {}

    for group_id, label, severity, patterns in RULE_GROUPS:
        compiled = [re.compile(p) for p in patterns]
        group_hits = 0
        for line_no, line in enumerate(lines, start=1):
            if not line.strip():
                continue
            for rx in compiled:
                for m in rx.finditer(line):
                    group_hits += 1
                    start = max(0, m.start() - 18)
                    end = min(len(line), m.end() + 18)
                    findings.append(
                        {
                            "group": group_id,
                            "label": label,
                            "severity": severity,
                            "line": line_no,
                            "match": m.group(0),
                            "snippet": line[start:end].strip(),
                        }
                    )
        counts[group_id] = group_hits

    return {
        "total_lines": len(lines),
        "total_chars": len(text),
        "total_hits": len(findings),
        "counts_by_group": counts,
        "findings": findings,
    }


def format_markdown(result: dict) -> str:
    out = [
        f"扫描完成：共 {result['total_lines']} 行 / {result['total_chars']} 字符，命中 {result['total_hits']} 处信号。",
        "",
    ]
    if not result["findings"]:
        out.append("未命中预置高危正则信号（仍须人工结合语境核查具体事实性主张、暗示性宣传与产品一致性）。")
        return "\n".join(out)

    by_group: dict[str, list[dict]] = {}
    for item in result["findings"]:
        by_group.setdefault(item["group"], []).append(item)

    for group_id, label, severity, _ in RULE_GROUPS:
        items = by_group.get(group_id, [])
        if not items:
            continue
        out.append(f"### [{severity}] {label}（{len(items)} 处）")
        for it in items:
            out.append(f"- L{it['line']} 命中 `{it['match']}`：……{it['snippet']}……")
        out.append("")
    return "\n".join(out).rstrip()


def main() -> int:
    parser = argparse.ArgumentParser(description="Pre-scan Chinese marketing copy for ad-compliance risk signals.")
    parser.add_argument("path", nargs="?", help="Path to text/markdown file (reads stdin if omitted)")
    parser.add_argument("--json", action="store_true", help="Output JSON instead of Markdown summary")
    args = parser.parse_args()

    if args.path:
        p = Path(args.path)
        if not p.is_file():
            print(f"ERROR: file not found: {p}", file=sys.stderr)
            return 2
        text = p.read_text(encoding="utf-8")
    else:
        text = sys.stdin.read()

    result = scan_text(text)
    if args.json:
        print(json.dumps(result, ensure_ascii=False, indent=2))
    else:
        print(format_markdown(result))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
