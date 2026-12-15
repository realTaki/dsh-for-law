#!/usr/bin/env python3
"""Deterministic GDPR Art. 35/36 DPIA threshold & residual-risk assessor.

Compatible with macOS system Python 3.9+ with zero third-party dependencies.
Evaluates:
  - GDPR Art. 35(3)(a)/(b)/(c) absolute mandatory triggers
  - EDPB WP 248 rev.01 nine high-risk criteria (>=2 presumption)
  - Multi-jurisdictional Art. 35(4) blacklist override
  - EDPB Opinion 28/2024 AI dual-phase (training vs deployment) reminder
  - Art. 35(1) pre-processing compliance gap check
  - Art. 36 prior consultation trigger from residual risk scores (L * S >= 10)
"""
from __future__ import annotations

import argparse
import json
from pathlib import Path
from typing import Any, Dict, List

ART_35_3_LABELS = {
    "art_35_3_a_profiling_legal_effect": "Art. 35(3)(a) 系统广泛自动化评估/画像且产生法律或类似重大影响",
    "art_35_3_b_large_scale_special_or_criminal": "Art. 35(3)(b) 大规模处理 Art. 9 特殊类别或 Art. 10 刑事数据",
    "art_35_3_c_large_scale_public_monitoring": "Art. 35(3)(c) 对公众可进入区域进行大规模系统性监控",
}

WP248_LABELS = {
    "evaluation_or_scoring": "1. 评估或打分（含画像与预测）",
    "automated_decision_legal_effect": "2. 产生法律或类似重大影响的自动化决策",
    "systematic_monitoring": "3. 系统性监控",
    "sensitive_or_highly_personal_data": "4. 敏感或高度个人化数据",
    "large_scale_processing": "5. 大规模数据处理",
    "matching_or_combining_datasets": "6. 匹配或合并数据集",
    "vulnerable_data_subjects": "7. 弱势数据主体（儿童/员工/患者等）",
    "innovative_tech_or_org_solution": "8. 新技术或组织方案的创新性应用（AI/生物识别/IoT）",
    "prevents_right_or_service": "9. 阻碍数据主体行使权利或使用服务/合同",
}


def classify_score(score: int) -> str:
    if score >= 16:
        return "CRITICAL"
    if score >= 10:
        return "HIGH"
    if score >= 5:
        return "MEDIUM"
    return "LOW"


def assess_dpia(data: Dict[str, Any]) -> Dict[str, Any]:
    art35_3 = data.get("art_35_3", {})
    absolute_hits = [
        label for key, label in ART_35_3_LABELS.items() if bool(art35_3.get(key))
    ]

    wp248 = data.get("wp248_criteria", {})
    criteria_hits = [
        label for key, label in WP248_LABELS.items() if bool(wp248.get(key))
    ]

    blacklist_hits: List[str] = list(data.get("national_blacklist_hits") or [])
    whitelist_hits: List[str] = list(data.get("national_whitelist_hits") or [])
    jurisdictions: List[str] = list(data.get("jurisdictions") or [])

    warnings: List[str] = []
    notes: List[str] = []

    if blacklist_hits and whitelist_hits:
        warnings.append(
            "存在跨法域黑白名单冲突：相关法域 Art. 35(4) 黑名单优先于其他法域白名单豁免，不可援引白名单免除 DPIA。"
        )

    if len(jurisdictions) > 1:
        notes.append(
            f"多法域处理（{', '.join(jurisdictions)}）：一站式机制（Art. 56）不免除逐国核查控制者与数据主体所在国 Art. 35(4) 黑名单的义务。"
        )

    if bool(data.get("processing_already_started")):
        warnings.append(
            "Art. 35(1) 合规缺口：DPIA 属于处理开始前的前置法定义务；业务已提前上线，须立即补做并在报告中如实披露合规缺口。"
        )

    if bool(data.get("involves_ai")):
        notes.append(
            "EDPB Opinion 28/2024 提示：AI 训练（Training）与部署（Deployment）须分阶段独立评估；部署方不可直接照搬模型供应商 DPIA。"
        )
        if bool(data.get("high_risk_ai_act")):
            notes.append(
                "EU AI Act 联动提示：高风险 AI 系统可能另须开展基本权利影响评估（FRIA），本 DPIA 不可替代 FRIA。"
            )

    if bool(data.get("special_category_data")) and not bool(
        data.get("art_9_2_exception_identified")
    ):
        warnings.append(
            "Art. 9 + Art. 6 双重叠加缺口：涉及特殊类别数据，除 Art. 6(1) 合法性基础外，必须同时明确 Art. 9(2) 例外事由。"
        )

    if absolute_hits:
        verdict = "DPIA_REQUIRED"
        reason = f"触发 Art. 35(3) 绝对强制情形（{len(absolute_hits)} 项），无权衡余地。"
    elif blacklist_hits:
        verdict = "DPIA_REQUIRED"
        reason = f"命中成员国 Art. 35(4) 强制黑名单（{', '.join(blacklist_hits)}）。"
    elif len(criteria_hits) >= 2:
        verdict = "DPIA_REQUIRED"
        reason = f"命中 EDPB WP 248 九项高风险标准中的 {len(criteria_hits)} 项（≥2 项强推定须做 DPIA；若拟豁免须书面详尽论证并经 DPO 审阅）。"
    elif len(criteria_hits) == 1:
        verdict = "DPIA_RECOMMENDED"
        reason = "仅命中 1 项 EDPB 标准，未达 2 项强推定，但仍建议结合场景与国家黑名单审慎评估或留存免除说明。"
    else:
        verdict = "DPIA_NOT_REQUIRED"
        reason = "未触发 Art. 35(3)、成员国黑名单及 EDPB 高风险标准；如处理架构变更须重新评估。"

    residual_risks = data.get("residual_risks") or []
    evaluated_risks = []
    high_or_critical = 0
    for idx, item in enumerate(residual_risks, start=1):
        likelihood = int(item.get("likelihood", 1))
        severity = int(item.get("severity", 1))
        score = likelihood * severity
        level = classify_score(score)
        if level in {"HIGH", "CRITICAL"}:
            high_or_critical += 1
        evaluated_risks.append(
            {
                "id": item.get("id") or f"R-{idx:02d}",
                "description": item.get("description", ""),
                "likelihood": likelihood,
                "severity": severity,
                "score": score,
                "level": level,
            }
        )

    art36_required = high_or_critical > 0
    if art36_required:
        release_position = "ART_36_PRIOR_CONSULTATION_REQUIRED"
        warnings.append(
            f"Art. 36 事前磋商触发：缓解后仍有 {high_or_critical} 项残余风险为 HIGH/CRITICAL，禁止直接上线，须先向主管监管机构提交 Art. 36 事前磋商（法定周期 8 周，可延 6 周）。"
        )
    elif verdict == "DPIA_REQUIRED" and not evaluated_risks:
        release_position = "PENDING_RISK_REGISTER"
    elif warnings:
        release_position = "ACCEPTABLE_WITH_CONDITIONS"
    else:
        release_position = "ACCEPTABLE"

    return {
        "threshold_verdict": verdict,
        "verdict_reason": reason,
        "art_35_3_hits": absolute_hits,
        "wp248_criteria_count": len(criteria_hits),
        "wp248_criteria_hits": criteria_hits,
        "national_blacklist_hits": blacklist_hits,
        "art_36_consultation_required": art36_required,
        "release_position": release_position,
        "residual_risks_evaluated": evaluated_risks,
        "warnings": warnings,
        "notes": notes,
    }


def main() -> int:
    parser = argparse.ArgumentParser(
        description="Deterministic GDPR Art. 35/36 DPIA threshold & residual-risk assessor"
    )
    parser.add_argument(
        "--input", required=True, help="Path to JSON file describing processing facts"
    )
    args = parser.parse_args()

    payload = json.loads(Path(args.input).read_text(encoding="utf-8"))
    result = assess_dpia(payload)
    print(json.dumps(result, ensure_ascii=False, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
