#!/usr/bin/env python3
"""Deterministic OSS license prescan & copyleft risk classifier.

Classifies dependencies by license family, deployment mode (saas|binary|internal|embedded),
and linking mode (static|dynamic|network|unknown), flags unknown/non-OSI licenses,
checks known incompatible combinations (e.g. GPL-2.0-only + Apache-2.0), and flags
historically relicensed packages (redis, mongodb, elasticsearch, terraform, hashicorp).
"""

from __future__ import annotations

import argparse
import csv
import json
import re
from pathlib import Path
from typing import Any

PERMISSIVE = {
    "MIT", "BSD-2-CLAUSE", "BSD-3-CLAUSE", "APACHE-2.0", "ISC", "ZLIB", "0BSD", "ARTISTIC-2.0", "BSL-1.0",
}
PUBLIC_DOMAIN = {"CC0-1.0", "UNLICENSE", "WTFPL"}
WEAK_COPYLEFT = {"LGPL-2.1", "LGPL-2.1-ONLY", "LGPL-2.1-OR-LATER", "LGPL-3.0", "LGPL-3.0-ONLY", "LGPL-3.0-OR-LATER", "MPL-2.0", "EPL-1.0", "EPL-2.0", "CDDL-1.0", "CDDL-1.1"}
STRONG_COPYLEFT = {"GPL-2.0", "GPL-2.0-ONLY", "GPL-2.0-OR-LATER", "GPL-3.0", "GPL-3.0-ONLY", "GPL-3.0-OR-LATER", "AGPL-3.0", "AGPL-3.0-ONLY", "AGPL-3.0-OR-LATER", "OSL-3.0", "EUPL-1.2"}
NON_OSI = {"SSPL-1.0", "SSPL", "BUSL-1.1", "BSL-1.1", "COMMONS-CLAUSE", "ELASTIC-2.0", "ELASTIC-LICENSE", "CONFLUENT-COMMUNITY", "FSL-1.1-MIT", "FAIR-SOURCE"}
RELICENSE_WATCH = {"redis", "mongodb", "mongo", "elasticsearch", "kibana", "terraform", "vault", "consul", "nomad", "minio"}


def classify_license(raw_lic: str) -> tuple[str, str]:
    lic = (raw_lic or "").strip().upper()
    if not lic or lic in {"UNKNOWN", "NONE", "UNLICENSED", "PROPRIETARY", "CUSTOM"}:
        return "UNKNOWN", "未知／专有（禁止默认宽松型）"
    if " OR " in lic or " AND " in lic:
        # Dual or compound expression: flag for careful human review
        if any(k in lic for k in ("AGPL", "GPL-2", "GPL-3")):
            return "STRONG_COPYLEFT", "复合／双许可（含强 Copyleft，须确认所选分支）"
        if any(k in lic for k in ("SSPL", "BUSL", "ELASTIC", "COMMONS")):
            return "NON_OSI", "复合许可（含非 OSI 源码可用条款）"
        return "DUAL_OR_COMPOUND", "复合／双许可（须核实适用哪一许可证）"
    if lic in NON_OSI or any(k in lic for k in ("SSPL", "BUSL", "ELASTIC", "COMMONS-CLAUSE", "CONFLUENT")):
        return "NON_OSI", "非 OSI 源码可用（非真正开源）"
    if lic in STRONG_COPYLEFT or lic.startswith(("AGPL", "GPL-")):
        return "STRONG_COPYLEFT", "强 Copyleft"
    if lic in WEAK_COPYLEFT or lic.startswith(("LGPL", "MPL-", "EPL-", "CDDL")):
        return "WEAK_COPYLEFT", "弱 Copyleft"
    if lic in PUBLIC_DOMAIN:
        return "PUBLIC_DOMAIN", "公有领域／放弃（注意中国法署名权不可放弃）"
    if lic in PERMISSIVE:
        return "PERMISSIVE", "宽松型"
    return "UNKNOWN", "未识别／自定义许可证（须人工核查原文）"


def assess_risk(lic_raw: str, family: str, deploy: str, linking: str) -> tuple[str, str]:
    lic = (lic_raw or "").strip().upper()
    if family == "UNKNOWN":
        return "RED", "许可证未知或未识别，禁止按宽松型放行，发布前须人工核验 LICENSE 原文与文件头"
    if family == "NON_OSI":
        if deploy in {"saas", "binary"}:
            return "RED", "非 OSI 源码可用许可证（SSPL/BUSL/Elastic 等），极易与商业托管或分发模式冲突，须法务评估或商业许可"
        return "ORANGE", "非 OSI 源码可用许可证，须核对具体商业使用限制条款"
    if family == "STRONG_COPYLEFT":
        is_agpl = "AGPL" in lic
        if deploy == "saas":
            if is_agpl:
                return "RED", "SaaS 模式下 AGPL 触发网络交互源码披露义务（微服务 API 后亦触发），须替换或获律师特批"
            return "LOW", "SaaS 模式下非 AGPL 的强 Copyleft 通常不触发分发，但须确认无前端/客户端分发且留意版本边界"
        if deploy in {"binary", "embedded"}:
            return "RED", f"{deploy} 分发模式下强 Copyleft 直接触发整套衍生作品源码披露（嵌入式更涉可复现构建与安装说明）"
        return "ORANGE" if is_agpl else "LOW", "仅内部使用通常不触发分发；如外部用户可通过网络交互，AGPL 仍触发"
    if family == "WEAK_COPYLEFT":
        is_lgpl = "LGPL" in lic
        if deploy in {"binary", "embedded"}:
            if is_lgpl and linking == "static":
                return "RED", "专有产品中静态链接 LGPL 构成基于库的作品，触发强 Copyleft 风险"
            if is_lgpl and linking == "dynamic":
                return "LOW", "动态链接 LGPL 通常允许，但须满足重新链接与署名/库源码提供义务"
            return "ORANGE", "弱 Copyleft（LGPL/MPL/EPL）须核查实际链接方式（静态 vs 动态）或修改文件级源码披露义务"
        return "YELLOW", "SaaS／内部模式下弱 Copyleft 通常风险较低，但如修改原文件或对外分发须补齐披露"
    if family == "DUAL_OR_COMPOUND":
        return "ORANGE", "双许可或复合许可，须书面锁定所选许可证分支并核验兼容性"
    if family == "PUBLIC_DOMAIN":
        return "YELLOW", "公有领域声明在部分法域（含中国《著作权法》署名权不可放弃）效力存疑，建议仍保留署名"
    return "LOW", "宽松型许可证，构建时保留 LICENSE 文本与署名（Apache-2.0 另须保留 NOTICE）"


def load_entries(path: Path) -> list[dict[str, str]]:
    name = path.name.lower()
    text = path.read_text(encoding="utf-8")
    if name == "package.json":
        data = json.loads(text)
        entries = []
        if data.get("license"):
            entries.append({"name": data.get("name", "(root)"), "version": data.get("version", ""), "license": str(data["license"])})
        for sec in ("dependencies", "optionalDependencies"):
            for k, v in (data.get(sec) or {}).items():
                entries.append({"name": k, "version": str(v), "license": "UNKNOWN"})
        return entries
    if path.suffix.lower() == ".json":
        data = json.loads(text)
        if isinstance(data, list):
            return [{"name": str(x.get("name", "")), "version": str(x.get("version", "")), "license": str(x.get("license", "")), "linking": str(x.get("linking", ""))} for x in data]
        if "components" in data:  # CycloneDX
            out = []
            for c in data["components"]:
                lics = []
                for l in c.get("licenses", []):
                    if "license" in l:
                        lics.append(l["license"].get("id") or l["license"].get("name") or "")
                    elif "expression" in l:
                        lics.append(l["expression"])
                out.append({"name": c.get("name", ""), "version": c.get("version", ""), "license": " OR ".join(x for x in lics if x) or "UNKNOWN"})
            return out
        if "packages" in data:  # SPDX
            return [{"name": p.get("name", ""), "version": p.get("versionInfo", ""), "license": p.get("licenseConcluded") or p.get("licenseDeclared") or "UNKNOWN"} for p in data["packages"]]
        raise ValueError("不支持的 JSON 清单结构（支持数组、CycloneDX、SPDX 或 package.json）")
    if path.suffix.lower() == ".csv":
        return [{"name": r.get("name", ""), "version": r.get("version", ""), "license": r.get("license", ""), "linking": r.get("linking", "")} for r in csv.DictReader(text.splitlines())]
    # requirements.txt fallback
    entries = []
    for line in text.splitlines():
        line = line.strip()
        if not line or line.startswith("#"):
            continue
        m = re.split(r"[=<>!~]+", line, maxsplit=1)
        entries.append({"name": m[0].strip(), "version": m[1].strip() if len(m) > 1 else "", "license": "UNKNOWN"})
    return entries


def analyze(entries: list[dict[str, str]], deploy: str, default_linking: str) -> dict[str, Any]:
    rows = []
    counts = {"RED": 0, "ORANGE": 0, "YELLOW": 0, "LOW": 0}
    seen_lics: set[str] = set()
    relicense_alerts: list[str] = []

    for e in entries:
        pkg = e.get("name", "unknown-pkg")
        ver = e.get("version", "")
        lic = e.get("license", "UNKNOWN")
        linking = (e.get("linking") or default_linking).strip().lower()
        fam, fam_label = classify_license(lic)
        sev, advice = assess_risk(lic, fam, deploy, linking)
        counts[sev] += 1
        seen_lics.add(lic.strip().upper())
        if any(w in pkg.lower() for w in RELICENSE_WATCH):
            relicense_alerts.append(f"{pkg}@{ver or '?'}（历史上曾变更许可证，须核实当前锁定版本的实际 LICENSE 原文）")
        rows.append(
            {
                "package": f"{pkg}@{ver}" if ver else pkg,
                "license": lic or "UNKNOWN",
                "family": fam,
                "family_label": fam_label,
                "linking": linking,
                "severity": sev,
                "advice": advice,
            }
        )

    incompatibilities: list[str] = []
    has_gpl2_only = any(x in {"GPL-2.0-ONLY", "GPL-2.0"} for x in seen_lics)
    has_apache2 = "APACHE-2.0" in seen_lics
    if has_gpl2_only and has_apache2:
        incompatibilities.append("🔴 检测到 GPL-2.0(-only) 与 Apache-2.0 同时存在：历史上属于已知不兼容组合，合并分发存在冲突风险")

    order = {"RED": 0, "ORANGE": 1, "YELLOW": 2, "LOW": 3}
    rows.sort(key=lambda r: (order[r["severity"]], r["package"]))
    return {
        "deployment_mode": deploy,
        "total": len(rows),
        "counts": counts,
        "incompatibilities": incompatibilities,
        "relicense_alerts": relicense_alerts,
        "items": rows,
    }


def render_markdown(res: dict[str, Any]) -> str:
    c = res["counts"]
    sev_icon = {"RED": "🔴 严重", "ORANGE": "🟠 高", "YELLOW": "🟡 中", "LOW": "🟢 低"}
    lines = [
        f"### 开源软件许可证合规初筛（部署模式：`{res['deployment_mode']}`，共 {res['total']} 项）",
        "",
        f"- **风险分布**：🔴 严重 {c['RED']} ｜ 🟠 高 {c['ORANGE']} ｜ 🟡 中 {c['YELLOW']} ｜ 🟢 低 {c['LOW']}",
    ]
    if res["incompatibilities"]:
        lines.append("- **不兼容组合预警**：" + "；".join(res["incompatibilities"]))
    if res["relicense_alerts"]:
        lines.append("- **历史变脸包核查**：" + "；".join(res["relicense_alerts"]))

    lines.extend(["", "| 风险 | 包名@版本 | 许可证 | 分类 | 链接方式 | 建议动作 |", "|---|---|---|---|---|---|"])
    for r in res["items"]:
        lines.append(f"| {sev_icon[r['severity']]} | `{r['package']}` | `{r['license']}` | {r['family_label']} | {r['linking']} | {r['advice']} |")
    return "\n".join(lines)


def main() -> int:
    parser = argparse.ArgumentParser(description="Deterministic OSS license prescan & copyleft classifier.")
    parser.add_argument("--manifest", help="Path to JSON/CSV/CycloneDX/SPDX/package.json/requirements.txt")
    parser.add_argument("--items", help="Inline comma-separated pkg:license pairs, e.g. 'redis:SSPL-1.0,libx:LGPL-2.1,foo:MIT'")
    parser.add_argument("--deploy", required=True, choices=["saas", "binary", "internal", "embedded"], help="Deployment mode")
    parser.add_argument("--linking", default="unknown", choices=["static", "dynamic", "network", "unknown"], help="Default linking mode")
    parser.add_argument("--json", action="store_true", help="Output JSON")
    args = parser.parse_args()

    if args.manifest:
        entries = load_entries(Path(args.manifest))
    elif args.items:
        entries = []
        for tok in args.items.split(","):
            tok = tok.strip()
            if not tok:
                continue
            if ":" in tok:
                pkg, lic = tok.split(":", 1)
                entries.append({"name": pkg.strip(), "version": "", "license": lic.strip()})
            else:
                entries.append({"name": tok, "version": "", "license": "UNKNOWN"})
    else:
        parser.error("必须提供 --manifest <路径> 或 --items <pkg:license,...>")
        return 2

    res = analyze(entries, args.deploy, args.linking)
    if args.json:
        print(json.dumps(res, ensure_ascii=False, indent=2))
    else:
        print(render_markdown(res))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
