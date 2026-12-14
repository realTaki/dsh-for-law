#!/usr/bin/env python3
"""Deterministic compliance & placeholder checker for GDPR Privacy Notices and Cookie Policies."""

from __future__ import annotations

import argparse
import json
import pathlib
import re
import sys

PRIVACY_REQUIRED_CHECKS = [
    ("controller_identity", "控制者身份与联系方式 (Art. 13(1)(a))", r"控制者|Controller|Verantwortlicher|Responsable"),
    ("purposes_and_legal_basis", "处理目的与合法性基础 (Art. 13(1)(c) / Art. 6)", r"Art\.?\s*6|合法性基础|Legal Basis|Rechtsgrundlage"),
    ("recipients", "数据接收方或处理者类别 (Art. 13(1)(e))", r"接收方|处理者|Recipients|Processors|Empfänger"),
    ("transfers", "跨境传输与保障机制 (Art. 13(1)(f))", r"跨境|第三国|SCC|Adequacy|Transfer|Drittland"),
    ("retention", "存储期限或确定标准 (Art. 13(2)(a))", r"留存|存储期限|保存期限|Retention|Speicherdauer"),
    ("subject_rights", "数据主体权利 (Art. 13(2)(b))", r"访问权|更正|删除|可携带|Your Rights|Betroffenenrechte"),
    ("art21_objection", "Art. 21 反对权单独醒目披露 (Art. 21(4))", r"Art\.?\s*21|反对权|Right to Object|Widerspruchsrecht"),
    ("complaint_right", "向监管机构投诉的权利 (Art. 13(2)(d))", r"监管机构|投诉|Supervisory Authority|Aufsichtsbehörde|CNIL|ICO"),
    ("update_date", "生效或最后更新日期", r"更新日期|生效日期|Last updated|Stand:|Dernière mise à jour"),
]

COOKIE_REQUIRED_CHECKS = [
    ("cookie_definition", "Cookie 及终端追踪技术说明", r"Cookie|追踪器|LocalStorage|SDK"),
    ("categories", "严格必要 vs 需同意类别区分", r"严格必要|Strictly Necessary|必要\s*Cookie"),
    ("prior_consent", "事前同意与同等便捷拒绝机制", r"拒绝|Reject|Opt-in|事前同意|同等便捷"),
    ("cookie_table", "具体 Cookie 名称/提供方/用途/期限清单表", r"\|.*提供方.*\|.*期限|\|.*Provider.*\|.*Duration"),
    ("retention_limit", "留存期限核查（推荐 6 个月/上限 13 个月）", r"6\s*个月|13\s*个月|6 months|13 months"),
    ("manage_preferences", "偏好管理面板与浏览器禁用指引", r"Cookie\s*设置|偏好|CMP|浏览器"),
    ("update_date", "更新日期与联系方式", r"更新日期|生效日期|Last updated"),
]

PLACEHOLDER_PATTERNS = [
    re.compile(r"\[(?:待填|待补填|TO BE COMPLETED|TODO|INSERT[^\]]*|公司名称|日期|邮箱)\]"),
    re.compile(r"_{3,}"),
    re.compile(r"\bTBD\b"),
]


def check_document(text: str, mode: str) -> dict:
    checks = PRIVACY_REQUIRED_CHECKS if mode == "privacy" else COOKIE_REQUIRED_CHECKS
    missing = []
    passed = []
    for key, label, pattern in checks:
        if re.search(pattern, text, re.IGNORECASE):
            passed.append({"key": key, "label": label})
        else:
            missing.append({"key": key, "label": label})

    placeholders = []
    for idx, line in enumerate(text.splitlines(), start=1):
        for pat in PLACEHOLDER_PATTERNS:
            for m in pat.finditer(line):
                placeholders.append({"line": idx, "match": m.group(0)})

    # Detect over-retention > 13 months in cookie policy mode
    warnings = []
    if mode == "cookie":
        for m in re.finditer(r"(\d+)\s*(?:个月|months?)", text, re.IGNORECASE):
            val = int(m.group(1))
            if val > 13 and val != 25:  # 25 months is CNIL exempt analytics data ceiling
                warnings.append(f"检测到 {m.group(0)}，超出 CNIL 常规 Cookie 最长 13 个月上限，请核实是否合法")

    return {
        "mode": mode,
        "passed_count": len(passed),
        "total_checks": len(checks),
        "missing_disclosures": missing,
        "unfilled_placeholders_count": len(placeholders),
        "unfilled_placeholders_sample": placeholders[:20],
        "warnings": warnings,
        "ready_for_publication": len(missing) == 0 and len(placeholders) == 0 and len(warnings) == 0,
    }


def main() -> int:
    parser = argparse.ArgumentParser(description="Check drafted GDPR Privacy Notice or Cookie Policy for missing clauses and placeholders")
    parser.add_argument("file", type=pathlib.Path, help="Path to drafted Markdown file")
    parser.add_argument("--mode", choices=["privacy", "cookie"], default="privacy")
    args = parser.parse_args()

    text = args.file.read_text(encoding="utf-8")
    report = check_document(text, args.mode)
    sys.stdout.write(json.dumps(report, ensure_ascii=False, indent=2) + "\n")
    return 0 if report["ready_for_publication"] else 2


if __name__ == "__main__":
    raise SystemExit(main())
