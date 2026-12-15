#!/usr/bin/env python3
"""Deterministic Due Diligence Data Room Auditor & Readiness Scorer (Python 3.9+, zero-dep).

Supports:
1. --dir <dataroom_folder>  : Scans real local folder filenames against standard DD categories.
2. --manifest <manifest.json>: Audits an explicit JSON checklist of present items + red flags.
3. --deal-type safe | series_a | ma_sellside : Applies round-specific required document baselines.
"""

from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path
from typing import Any

# Category weights sum to 100
CATEGORY_WEIGHTS = {
    "01_Corporate": 15,
    "02_Financial": 25,
    "03_Cap_Table": 15,
    "04_Contracts_Commercial": 15,
    "05_IP_Technical": 10,
    "06_HR_Team": 10,
    "07_Legal_Compliance": 10,
}

# (key, category, label, severity, filename_keywords, rounds)
CHECKLIST: list[tuple[str, str, str, str, list[str], set[str]]] = [
    ("cert_inc", "01_Corporate", "营业执照 / Certificate of Incorporation", "CRITICAL", ["license", "incorporation", "charter", "营业执照"], {"safe", "series_a", "ma_sellside"}),
    ("articles", "01_Corporate", "公司章程 / Bylaws", "CRITICAL", ["bylaw", "article", "operating", "章程"], {"safe", "series_a", "ma_sellside"}),
    ("board_resolutions", "01_Corporate", "近3年股东会/董事会决议", "HIGH", ["resolution", "minutes", "决议", "会议纪要"], {"series_a", "ma_sellside"}),
    ("org_chart", "01_Corporate", "股权架构图与子公司清单", "MEDIUM", ["org", "subsidiar", "架构", "子公司"], {"series_a", "ma_sellside"}),

    ("fin_statements", "02_Financial", "近3年财务报表/审计报告", "CRITICAL", ["audit", "financial", "statement", "审计", "财报", "报表"], {"series_a", "ma_sellside"}),
    ("mgmt_accounts", "02_Financial", "近12个月月度管理层报表", "CRITICAL", ["management", "monthly", "p&l", "损益", "月报", "流水"], {"safe", "series_a", "ma_sellside"}),
    ("fin_model", "02_Financial", "财务预测模型（含假设）", "HIGH", ["model", "forecast", "budget", "预测", "模型"], {"safe", "series_a", "ma_sellside"}),
    ("tax_returns", "02_Financial", "近3年纳税申报表与完税证明", "CRITICAL", ["tax", "完税", "纳税", "税务"], {"series_a", "ma_sellside"}),
    ("ar_ap_aging", "02_Financial", "应收/应付账龄表", "MEDIUM", ["aging", "receivable", "payable", "账龄", "应收", "应付"], {"ma_sellside"}),

    ("cap_table", "03_Cap_Table", "完全稀释股权结构表（Cap Table）", "CRITICAL", ["cap_table", "captable", "cap-table", "股权结构", "股东名册"], {"safe", "series_a", "ma_sellside"}),
    ("esop_plan", "03_Cap_Table", "员工期权激励计划与授予明细", "HIGH", ["option", "esop", "equity_plan", "期权", "激励"], {"series_a", "ma_sellside"}),
    ("financing_docs", "03_Cap_Table", "历轮融资协议 / SAFE / 股东协议", "CRITICAL", ["safe", "sha", "ira", "convertible", "融资", "股东协议", "增资"], {"safe", "series_a", "ma_sellside"}),
    ("valuation_409a", "03_Cap_Table", "最新估值报告 / 出资实缴凭证", "MEDIUM", ["409a", "valuation", "验资", "实缴", "估值"], {"series_a", "ma_sellside"}),

    ("top_customers", "04_Contracts_Commercial", "前十大客户合同", "CRITICAL", ["customer", "client", "msa", "客户", "销售合同"], {"series_a", "ma_sellside"}),
    ("key_vendors", "04_Contracts_Commercial", "核心供应商与渠道合同", "HIGH", ["vendor", "supplier", "采购", "供应"], {"series_a", "ma_sellside"}),
    ("leases_loans", "04_Contracts_Commercial", "租赁、借款及对外担保协议", "HIGH", ["lease", "loan", "debt", "guarantee", "租赁", "借款", "担保"], {"series_a", "ma_sellside"}),
    ("coc_schedule", "04_Contracts_Commercial", "控制权变更（CoC）与同意清单", "CRITICAL", ["change_of_control", "coc", "consent", "控制权变更", "同意清单"], {"ma_sellside"}),

    ("ip_registry", "05_IP_Technical", "专利/商标/软著/域名权属清单", "HIGH", ["patent", "trademark", "copyright", "ip_list", "专利", "商标", "软著"], {"series_a", "ma_sellside"}),
    ("piia_assignments", "05_IP_Technical", "创始人及核心员工 IP 归属协议（PIIA）", "CRITICAL", ["piia", "ciia", "ip_assign", "职务发明", "知识产权归属", "保密协议"], {"safe", "series_a", "ma_sellside"}),
    ("open_source_sbom", "05_IP_Technical", "开源软件许可清单（SBOM）", "HIGH", ["sbom", "open_source", "oss", "开源"], {"ma_sellside"}),

    ("employee_roster", "06_HR_Team", "员工花名册与核心高管履历", "HIGH", ["roster", "headcount", "org_team", "花名册", "人员名单"], {"series_a", "ma_sellside"}),
    ("employment_agreements", "06_HR_Team", "标准劳动合同、竞业协议与员工手册", "HIGH", ["employment", "handbook", "noncompete", "劳动合同", "竞业", "手册"], {"series_a", "ma_sellside"}),
    ("social_security", "06_HR_Team", "社保公积金合规缴纳证明", "HIGH", ["social", "payroll", "benefit", "社保", "公积金", "薪酬"], {"ma_sellside"}),

    ("permits_licenses", "07_Legal_Compliance", "行业前置经营许可证", "CRITICAL", ["permit", "icp", "edi", "许可证", "资质"], {"series_a", "ma_sellside"}),
    ("privacy_compliance", "07_Legal_Compliance", "隐私政策与数据合规评估", "MEDIUM", ["privacy", "gdpr", "pipl", "pia", "隐私", "数据合规"], {"series_a", "ma_sellside"}),
    ("litigation_list", "07_Legal_Compliance", "未决诉讼/仲裁/行政处罚披露清单", "CRITICAL", ["litigation", "dispute", "penalty", "诉讼", "仲裁", "处罚"], {"series_a", "ma_sellside"}),
    ("insurance", "07_Legal_Compliance", "商业保险保单（D&O/责任险等）", "MEDIUM", ["insurance", "policy", "保险", "保单"], {"ma_sellside"}),
]


def scan_directory(root: Path) -> set[str]:
    matched_keys: set[str] = set()
    all_names: list[str] = []
    for p in root.rglob("*"):
        if p.is_file() and not p.name.startswith("."):
            all_names.append(str(p.relative_to(root)).lower())

    for key, _cat, _label, _sev, keywords, _rounds in CHECKLIST:
        for name in all_names:
            if any(kw.lower() in name for kw in keywords):
                matched_keys.add(key)
                break
    return matched_keys


def audit(deal_type: str, present_keys: set[str], red_flags: list[str] | None = None) -> dict[str, Any]:
    by_cat: dict[str, list[dict[str, Any]]] = {cat: [] for cat in CATEGORY_WEIGHTS}
    gaps: list[dict[str, Any]] = []

    for key, cat, label, sev, _kws, rounds in CHECKLIST:
        if deal_type not in rounds:
            continue
        is_present = key in present_keys
        by_cat[cat].append({"key": key, "label": label, "severity": sev, "present": is_present})
        if not is_present:
            gaps.append({"category": cat, "key": key, "label": label, "severity": sev})

    category_scores: dict[str, Any] = {}
    total_weight_used = 0.0
    weighted_sum = 0.0

    for cat, weight in CATEGORY_WEIGHTS.items():
        items = by_cat[cat]
        if not items:
            continue
        present_cnt = sum(1 for i in items if i["present"])
        ratio = present_cnt / len(items)
        total_weight_used += weight
        weighted_sum += ratio * weight
        category_scores[cat] = {
            "weight": weight,
            "required": len(items),
            "present": present_cnt,
            "score_pct": round(ratio * 100, 1),
        }

    overall_score = round((weighted_sum / total_weight_used) * 100, 1) if total_weight_used > 0 else 0.0
    # Deduct 10 pts per escalated red flag for readiness caution
    rf_list = red_flags or []
    adjusted_score = max(0.0, round(overall_score - 10.0 * len(rf_list), 1))

    if adjusted_score >= 90 and not rf_list:
        rating = "INVESTOR_READY"
    elif adjusted_score >= 75:
        rating = "MINOR_GAPS_1_2_WEEKS"
    elif adjusted_score >= 50:
        rating = "SIGNIFICANT_GAPS_HOLD"
    else:
        rating = "NOT_READY_DO_NOT_SHARE"

    sev_rank = {"CRITICAL": 0, "HIGH": 1, "MEDIUM": 2}
    gaps.sort(key=lambda g: (sev_rank.get(g["severity"], 9), g["category"]))

    return {
        "deal_type": deal_type,
        "raw_completeness_score": overall_score,
        "red_flag_count": len(rf_list),
        "adjusted_readiness_score": adjusted_score,
        "rating": rating,
        "category_breakdown": category_scores,
        "missing_count": len(gaps),
        "critical_missing_count": sum(1 for g in gaps if g["severity"] == "CRITICAL"),
        "gaps": gaps,
        "red_flags": rf_list,
    }


def main() -> int:
    parser = argparse.ArgumentParser(description="Due Diligence Data Room Readiness Auditor")
    parser.add_argument("--deal-type", choices=["safe", "series_a", "ma_sellside"], default="series_a")
    group = parser.add_mutually_exclusive_group(required=True)
    group.add_argument("--dir", help="Path to local Data Room directory to scan")
    group.add_argument("--manifest", help="Path to JSON manifest {'present_keys': [...], 'red_flags': [...]}")
    args = parser.parse_args()

    if args.dir:
        root = Path(args.dir)
        if not root.is_dir():
            print(f"Error: directory not found: {root}", file=sys.stderr)
            return 2
        present = scan_directory(root)
        red_flags: list[str] = []
    else:
        data = json.loads(Path(args.manifest).read_text(encoding="utf-8"))
        present = set(data.get("present_keys", []))
        red_flags = list(data.get("red_flags", []))

    result = audit(args.deal_type, present, red_flags)
    print(json.dumps(result, ensure_ascii=False, indent=2))
    return 0


if __name__ == "__main__":
    sys.exit(main())
