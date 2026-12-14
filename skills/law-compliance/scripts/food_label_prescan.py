#!/usr/bin/env python3
"""Zero-dependency deterministic prescan for PRC food labels & food advertising copy.

Checks:
1. GB 7718 / GB 28050 mandatory label fields & SC license number format (SC + 14 digits).
2. High-risk illegal claims on ordinary foods:
   - Disease prevention / therapeutic claims (《食品安全法》第73条 / 《广告法》第17条)
   - Unapproved health-function claims without "蓝帽子" registration
   - "零添加 / 不添加 / 纯天然" pitfalls (GB 7718-2025 prohibition)
   - Absolute superlatives (《广告法》第9条)
   - Infant formula prohibited claims (《广告法》第20条)

Usage:
    python3 food_label_prescan.py --input label.txt --mode all [--json]
    python3 food_label_prescan.py --dir ./labels/ --mode label
"""
from __future__ import annotations

import argparse
import json
import re
import sys
from pathlib import Path

MANDATORY_LABEL_FIELDS = [
    ("食品名称", r"(食品名称|产品名称|品名)", "GB 7718 强制标示项：须反映食品真实属性"),
    ("配料表", r"(配料表|配料\s*[:：])", "GB 7718 强制标示项：按加入量递减排列，复合配料须展开"),
    ("净含量/规格", r"(净含量|净重|规格\s*[:：])", "GB 7718 强制标示项：与食品名称排在展示版面同一视野"),
    ("生产者/经销者信息", r"(生产者|生产商|委托方|受托方|制造商|经销者|地址|联系方式|电话)", "GB 7718 强制标示项：须标明名称、地址及联系方式"),
    ("生产日期与保质期", r"(生产日期|保质期)", "GB 7718 强制标示项：须清晰标示年月日及保质期限"),
    ("贮存条件", r"(贮存条件|储存条件|保存条件|贮藏)", "GB 7718 强制标示项：须明示温湿度或避光等要求"),
    ("生产许可证编号(SC)", r"(生产许可证|SC\d{14})", "《食品生产许可管理办法》：须为 SC + 14 位数字（进口食品除外）"),
    ("产品标准代号", r"(产品标准|执行标准|GB/?T?\s*\d+|Q/[A-Z0-9]+|SB/T|QB/T|NY/T)", "GB 7718 强制标示项：须标明有效国标/行标/企标代号"),
    ("营养成分表", r"(营养成分表|能量|蛋白质|脂肪|碳水化合物|钠)", "GB 28050 强制标示项：须含 1+4 核心营养素及 NRV%"),
]

RISK_RULES = [
    (
        "HIGH",
        "疾病预防/治疗功能宣称",
        "《食品安全法》第73条、《广告法》第17条：普通食品与保健食品均严禁涉及疾病预防、治疗功能或使用医疗用语。",
        r"(治疗|治愈|根治|预防疾病|抗癌|防癌|降血压|降血糖|降血脂|降尿酸|消炎|杀菌|抑菌|抗病毒|软化血管|疏通血管|修复肝细胞|替代药物|药效|疗效)",
    ),
    (
        "HIGH",
        "婴幼儿配方食品禁用宣称",
        "《广告法》第20条：禁止声称全部或者部分替代母乳；婴配食品严禁明示或暗示益智、增加抵抗力等功能。",
        r"(替代母乳|母乳化|媲美母乳|最接近母乳|益智|提升智力|提高智商)",
    ),
    (
        "HIGH",
        "零添加/不添加/纯天然高频打假雷区",
        "GB 7718-2025 已明确禁止预包装食品使用“不添加”“零添加”等用语；“纯天然”极易触发职业打假与虚假宣传处罚。",
        r"(零添加|0添加|不添加任何|无任何添加|不含任何添加剂|纯天然|100%天然|零农残|无农药残留)",
    ),
    (
        "MEDIUM",
        "普通食品疑似暗示保健功能",
        "《食品安全法实施条例》第38条：未取得保健食品注册/备案（蓝帽子）的普通食品，不得明示或暗示保健功能。",
        r"(增强免疫力|提高免疫力|辅助降|减肥瘦身|燃脂|改善睡眠|助眠|抗疲劳|缓解体力疲劳|抗氧化|延缓衰老|美容养颜|通便润肠|护肝养胃|补钙壮骨)",
    ),
    (
        "MEDIUM",
        "广告法绝对化用语风险",
        "《广告法》第9条：除符合市场监管总局绝对化用语执法指南的法定豁免情形外，不得使用国家级、最高级、最佳等用语。",
        r"(国家级|最高级|最佳|第一品牌|销量第一|全网第一|顶级|极品|绝无仅有|史上最|唯一|100%有效)",
    ),
]


def scan_text(text: str, mode: str = "all", source: str = "<stdin>") -> dict:
    findings = []
    missing_fields = []

    if mode in ("all", "label"):
        for name, pattern, note in MANDATORY_LABEL_FIELDS:
            if not re.search(pattern, text, re.I):
                missing_fields.append({"field": name, "note": note})
        # Validate SC number format if SC appears
        sc_mentions = re.findall(r"SC[0-9A-Za-z\-]{4,20}", text)
        for sc in sc_mentions:
            if not re.fullmatch(r"SC\d{14}", sc):
                findings.append({
                    "severity": "HIGH",
                    "category": "SC生产许可证编号格式异常",
                    "matched": sc,
                    "basis": "食品生产许可证编号须为“SC”加 14 位阿拉伯数字。",
                })

    if mode in ("all", "ad", "label"):
        for sev, cat, basis, pattern in RISK_RULES:
            matches = sorted(set(m.group(0) for m in re.finditer(pattern, text, re.I)))
            if matches:
                findings.append({
                    "severity": sev,
                    "category": cat,
                    "matched": ", ".join(matches),
                    "basis": basis,
                })

    has_high = any(f["severity"] == "HIGH" for f in findings)
    status = "FAIL" if has_high else ("WARN" if (findings or missing_fields) else "PASS")
    return {
        "source": source,
        "mode": mode,
        "status": status,
        "missing_label_fields": missing_fields,
        "risk_findings": findings,
    }


def render_markdown(results: list[dict]) -> str:
    out = ["# 食品安全标签与文案初筛报告", ""]
    for res in results:
        out.append(f"## 文件：`{res['source']}`（结论：**{res['status']}**）")
        out.append("")
        if res["risk_findings"]:
            out.append("### 风险词与禁用宣称命中")
            out.append("| 风险等级 | 类别 | 命中文本 | 法规与踩坑说明 |")
            out.append("| --- | --- | --- | --- |")
            for f in res["risk_findings"]:
                out.append(f"| {f['severity']} | {f['category']} | `{f['matched']}` | {f['basis']} |")
            out.append("")
        else:
            out.append("- 未命中高频禁用宣称或绝对化用语（仍须人工核对产品类别、添加剂限量及配料递减顺序）。")
            out.append("")
        if res["missing_label_fields"]:
            out.append("### 疑似缺失的 GB 7718/28050 强制标示项")
            out.append("| 缺失项 | 核查说明 |")
            out.append("| --- | --- |")
            for m in res["missing_label_fields"]:
                out.append(f"| {m['field']} | {m['note']} |")
            out.append("")
    return "\n".join(out)


def main() -> int:
    parser = argparse.ArgumentParser(description="PRC Food Label & Ad Copy Deterministic Prescan")
    group = parser.add_mutually_exclusive_group(required=True)
    group.add_argument("--input", help="Single text/markdown file to scan")
    group.add_argument("--dir", help="Directory of .txt/.md files to batch scan")
    parser.add_argument("--mode", choices=["all", "label", "ad"], default="all")
    parser.add_argument("--json", action="store_true", help="Output JSON")
    args = parser.parse_args()

    results = []
    if args.input:
        p = Path(args.input)
        results.append(scan_text(p.read_text(encoding="utf-8", errors="replace"), args.mode, str(p)))
    else:
        root = Path(args.dir)
        files = sorted(f for f in root.rglob("*") if f.is_file() and f.suffix.lower() in {".txt", ".md"})
        for p in files:
            results.append(scan_text(p.read_text(encoding="utf-8", errors="replace"), args.mode, str(p)))

    if args.json:
        print(json.dumps(results if len(results) > 1 else (results[0] if results else {}), ensure_ascii=False, indent=2))
    else:
        print(render_markdown(results))

    return 2 if any(r["status"] == "FAIL" for r in results) else 0


if __name__ == "__main__":
    sys.exit(main())
