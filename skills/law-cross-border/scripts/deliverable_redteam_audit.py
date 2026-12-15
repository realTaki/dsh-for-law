#!/usr/bin/env python3
"""Static pre-distribution red-team audit for drafted cross-border legal Markdown deliverables.

Zero third-party dependencies; compatible with macOS system Python 3.9+.
Checks:
  1. Unfilled placeholders ([待填], [TBD], [TODO], [XX], <...>)
  2. Overconfident / absolute guarantee phrasing (guaranteed, 100% compliant, 绝对合规, 必然胜诉)
  3. Bare raw URLs without Markdown labels or verification status
  4. Presence of core disclaimer signals (legal advice boundary, jurisdiction scope, date/version)
"""
from __future__ import annotations

import argparse
import json
import re
from pathlib import Path
from typing import Any, Dict, List

PLACEHOLDER_PATTERNS = [
    re.compile(r"\[(?:待填|待核|待补|待算|TBD|TODO|INSERT[^\]]*|XX+%?|日期|公司名称|邮箱|N|§)\]"),
    re.compile(r"<(?:ID_NUMBER[^>]*|PDF文件名|页码|待填[^>]*|INSERT[^>]*)>"),
]

ABSOLUTE_PATTERNS = [
    (re.compile(r"\b100%\s*(?:compliant|legal|safe|guaranteed)\b", re.IGNORECASE), "绝对化合规保证"),
    (re.compile(r"\bguaranteed\s+to\s+(?:win|comply|succeed)\b", re.IGNORECASE), "绝对化结果保证"),
    (re.compile(r"(?:绝对合规|百分之百合规|必然胜诉|绝对无效|零风险|完全无风险)"), "绝对化中文法律断言"),
]

BARE_URL_RE = re.compile(r"(?<!\()(?<!\[)https?://[^\s\)\]>]+")

DISCLAIMER_CHECKS = [
    (
        "legal_advice_boundary",
        re.compile(r"(?:不构成(?:正式)?法律意见|not\s+legal\s+advice|仅供参考|当地执业律师复核)", re.IGNORECASE),
        "缺少「非正式法律意见 / 须当地执业律师复核」免责声明",
    ),
    (
        "jurisdiction_scope",
        re.compile(r"(?:适用法域|司法管辖区|jurisdiction|EU|EEA|GDPR|US|UK|美国|欧盟|英国|新加坡|香港)", re.IGNORECASE),
        "未明确界定适用司法管辖区范围",
    ),
    (
        "date_or_version",
        re.compile(r"(?:20\d{2}[-/年]\d{1,2}|截至|有效日期|版本|Effective\s+Date|as\s+of)", re.IGNORECASE),
        "未标注法规或检索截止日期/版本",
    ),
]


def audit_markdown(text: str) -> Dict[str, Any]:
    lines = text.splitlines()
    placeholders: List[Dict[str, Any]] = []
    absolutes: List[Dict[str, Any]] = []
    bare_urls: List[Dict[str, Any]] = []

    in_code_block = False
    for lineno, line in enumerate(lines, start=1):
        if line.strip().startswith("```"):
            in_code_block = not in_code_block
            continue
        if in_code_block:
            continue

        for pat in PLACEHOLDER_PATTERNS:
            for m in pat.finditer(line):
                placeholders.append({"line": lineno, "match": m.group(0)})

        for pat, label in ABSOLUTE_PATTERNS:
            for m in pat.finditer(line):
                absolutes.append({"line": lineno, "match": m.group(0), "category": label})

        for m in BARE_URL_RE.finditer(line):
            # Ignore URLs wrapped in backticks
            if f"`{m.group(0)}`" in line:
                continue
            bare_urls.append({"line": lineno, "url": m.group(0)})

    missing_disclaimers = [
        {"key": key, "message": msg}
        for key, pat, msg in DISCLAIMER_CHECKS
        if not pat.search(text)
    ]

    if placeholders or absolutes:
        readiness = "NEEDS_REVISION"
    elif missing_disclaimers:
        readiness = "READY_WITH_DISCLAIMER_FIX"
    else:
        readiness = "STATIC_CHECKS_PASSED"

    return {
        "static_readiness": readiness,
        "unfilled_placeholders_count": len(placeholders),
        "unfilled_placeholders_sample": placeholders[:20],
        "absolute_claims_count": len(absolutes),
        "absolute_claims": absolutes[:20],
        "bare_urls_count": len(bare_urls),
        "bare_urls_sample": bare_urls[:10],
        "missing_disclaimers": missing_disclaimers,
        "note": "静态预扫仅排除低级硬伤；所有法条编号、生效日期与数字仍须执行在线官方源核验。",
    }


def main() -> int:
    parser = argparse.ArgumentParser(
        description="Static pre-distribution red-team audit for cross-border legal Markdown deliverables"
    )
    parser.add_argument("file", help="Path to drafted Markdown file")
    args = parser.parse_args()

    text = Path(args.file).read_text(encoding="utf-8")
    result = audit_markdown(text)
    print(json.dumps(result, ensure_ascii=False, indent=2))
    return 0 if result["static_readiness"] == "STATIC_CHECKS_PASSED" else 1


if __name__ == "__main__":
    raise SystemExit(main())
