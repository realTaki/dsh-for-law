#!/usr/bin/env python3
"""Deterministic M&A & Fundraising Due Diligence Data Room readiness scorer.

Compatible with macOS system Python 3.9+ with zero third-party dependencies.
Supports:
  - Scanning a local DataRoom folder (`--dir`) against standard 8-category taxonomy
  - Or scoring an explicit manifest JSON (`--input`)
  - Normalized 100% category weights (fixing the 110% sum in community checklists)
  - Round-specific requirements: safe | series_a | ma
"""
from __future__ import annotations

import argparse
import json
from pathlib import Path
from typing import Any, Dict, List

CATEGORY_WEIGHTS = {
    "01_Corporate": 0.10,
    "02_Financial": 0.20,
    "03_Cap_Table": 0.20,
    "04_Contracts_Commercial": 0.15,
    "05_Intellectual_Property": 0.15,
    "06_HR_People": 0.05,
    "07_Legal_Compliance": 0.10,
    "08_Technical": 0.05,
}

ROUND_REQUIREMENTS: Dict[str, Dict[str, List[str]]] = {
    "safe": {
        "01_Corporate": ["certificate_of_incorporation"],
        "02_Financial": ["financial_model", "bank_statements"],
        "03_Cap_Table": ["cap_table", "safe_agreements"],
        "04_Contracts_Commercial": [],
        "05_Intellectual_Property": ["founders_ip_assignments"],
        "06_HR_People": [],
        "07_Legal_Compliance": [],
        "08_Technical": [],
    },
    "series_a": {
        "01_Corporate": ["certificate_of_incorporation", "bylaws", "board_resolutions"],
        "02_Financial": ["audited_financials", "monthly_management_accounts", "financial_model", "bank_statements"],
        "03_Cap_Table": ["cap_table", "stock_option_plan", "safe_or_notes", "409a_valuation"],
        "04_Contracts_Commercial": ["top_10_customer_contracts", "key_vendor_agreements"],
        "05_Intellectual_Property": ["founders_ip_assignments", "employee_contractor_ip_assignments", "oss_inventory"],
        "06_HR_People": ["employee_list", "executive_employment_agreements"],
        "07_Legal_Compliance": ["litigation_disclosure", "privacy_policy_tos", "insurance_dno"],
        "08_Technical": ["architecture_diagram", "security_audit_or_pentest"],
    },
    "ma": {
        "01_Corporate": ["certificate_of_incorporation", "bylaws", "board_resolutions", "foreign_qualifications"],
        "02_Financial": ["audited_financials_3yr", "monthly_management_accounts", "tax_returns_3yr", "ar_ap_aging"],
        "03_Cap_Table": ["cap_table", "stock_option_plan", "safe_or_notes", "409a_valuation"],
        "04_Contracts_Commercial": ["all_material_contracts", "change_of_control_review", "real_property_leases"],
        "05_Intellectual_Property": ["founders_ip_assignments", "employee_contractor_ip_assignments", "ip_registrations", "oss_inventory"],
        "06_HR_People": ["employee_list", "executive_employment_agreements", "benefits_plan_docs"],
        "07_Legal_Compliance": ["litigation_history_5yr", "regulatory_licenses", "gdpr_ccpa_dpa", "insurance_policies"],
        "08_Technical": ["architecture_diagram", "security_audit_or_pentest", "sla_uptime_history", "disaster_recovery_plan"],
    },
}

DEAL_STOPPER_KEYS = {
    "founders_ip_assignments",
    "409a_valuation",
    "audited_financials",
    "audited_financials_3yr",
    "cap_table",
    "change_of_control_review",
}


def interpret_score(score: float) -> str:
    if score >= 90:
        return "INVESTOR_READY"
    if score >= 75:
        return "GAP_CLOSURE_1_2_WEEKS"
    if score >= 50:
        return "SIGNIFICANT_GAPS_2_4_WEEKS"
    return "NOT_READY"


def scan_directory_to_manifest(root: Path, round_type: str) -> Dict[str, Any]:
    reqs = ROUND_REQUIREMENTS[round_type]
    present: Dict[str, List[str]] = {}
    all_files = [p for p in root.rglob("*") if p.is_file() and not p.name.startswith(".")]
    lower_paths = [(p, str(p.relative_to(root)).lower()) for p in all_files]

    for cat, items in reqs.items():
        matched: List[str] = []
        cat_prefix = cat.split("_", 1)[0]
        cat_files = [
            rel for _, rel in lower_paths if cat.lower() in rel or rel.startswith(cat_prefix + "_")
        ]
        for item in items:
            tokens = [t for t in item.split("_") if len(t) >= 3]
            if any(any(tok in f for tok in tokens) for f in cat_files):
                matched.append(item)
        present[cat] = matched
    return {"present_items": present, "scanned_file_count": len(all_files)}


def score_dataroom(manifest: Dict[str, Any], round_type: str) -> Dict[str, Any]:
    reqs = ROUND_REQUIREMENTS[round_type]
    present_map = manifest.get("present_items", {})

    breakdown: List[Dict[str, Any]] = []
    critical_gaps: List[str] = []
    weighted_total = 0.0
    active_weight_sum = 0.0

    for cat, weight in CATEGORY_WEIGHTS.items():
        required_items = reqs.get(cat, [])
        if not required_items:
            continue
        active_weight_sum += weight
        present_set = set(present_map.get(cat, []))
        matched = [i for i in required_items if i in present_set]
        missing = [i for i in required_items if i not in present_set]
        cat_score = round((len(matched) / len(required_items)) * 100.0, 1)
        weighted_total += cat_score * weight
        for m in missing:
            if m in DEAL_STOPPER_KEYS:
                critical_gaps.append(f"{cat}: {m}")
        breakdown.append(
            {
                "category": cat,
                "weight_pct": round(weight * 100, 1),
                "score": cat_score,
                "matched_count": len(matched),
                "required_count": len(required_items),
                "missing_items": missing,
            }
        )

    overall = round(weighted_total / active_weight_sum, 1) if active_weight_sum > 0 else 0.0
    return {
        "round_type": round_type,
        "overall_score": overall,
        "readiness_band": interpret_score(overall),
        "critical_deal_stoppers": critical_gaps,
        "category_breakdown": breakdown,
    }


def format_markdown(result: Dict[str, Any]) -> str:
    lines = [
        f"## Due Diligence Readiness Report ({result['round_type'].upper()})",
        "",
        f"- **Overall Score**: {result['overall_score']} / 100 (`{result['readiness_band']}`)",
        f"- **Critical Deal-Stoppers**: {len(result['critical_deal_stoppers'])}",
        "",
        "| Category | Weight | Score | Missing Items |",
        "| --- | ---: | ---: | --- |",
    ]
    for row in result["category_breakdown"]:
        missing_str = ", ".join(row["missing_items"]) if row["missing_items"] else "OK"
        lines.append(
            f"| {row['category']} | {row['weight_pct']}% | {row['score']}% | {missing_str} |"
        )
    if result["critical_deal_stoppers"]:
        lines.append("")
        lines.append("### Deal-Stoppers (Fix First)")
        for gap in result["critical_deal_stoppers"]:
            lines.append(f"- {gap}")
    return "\n".join(lines)


def main() -> int:
    parser = argparse.ArgumentParser(
        description="Due Diligence Data Room gap scanner & weighted readiness scorer"
    )
    src = parser.add_mutually_exclusive_group(required=True)
    src.add_argument("--dir", help="Local DataRoom directory to scan")
    src.add_argument("--input", help="Manifest JSON path with present_items by category")
    parser.add_argument(
        "--round",
        choices=["safe", "series_a", "ma"],
        default="series_a",
        help="Deal stage checklist to score against",
    )
    parser.add_argument("--format", choices=["json", "markdown"], default="json")
    args = parser.parse_args()

    if args.dir:
        manifest = scan_directory_to_manifest(Path(args.dir), args.round)
    else:
        manifest = json.loads(Path(args.input).read_text(encoding="utf-8"))

    result = score_dataroom(manifest, args.round)
    if args.format == "markdown":
        print(format_markdown(result))
    else:
        print(json.dumps(result, ensure_ascii=False, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
