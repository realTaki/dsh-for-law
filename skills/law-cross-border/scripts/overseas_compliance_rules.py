#!/usr/bin/env python3
"""Deterministic query and prescan tool for overseas marketing & privacy compliance rules.

Loads the 10 Apache-2.0 structured JSON rulebooks (208 rules across FTC Claims,
FTC Endorsements, FTC Dark Patterns, HIPAA, GDPR, SEC Rule 482, SEC Marketing,
CCPA, COPPA, and CAN-SPAM) bundled under:
  skills/law-cross-border/references/overseas-compliance-rules/

Zero third-party dependencies (Python 3.9+ stdlib only).
"""

from __future__ import annotations

import argparse
import json
import re
import sys
from collections import Counter
from pathlib import Path
from typing import Any

DEFAULT_RULES_DIR = (
    Path(__file__).resolve().parent.parent / "references" / "overseas-compliance-rules"
)

FRAMEWORK_ALIASES: dict[str, str] = {
    "ftc-claims": "rules-ftc-claims.json",
    "ftc_claims": "rules-ftc-claims.json",
    "ftc-endorsements": "rules-ftc-endorsements.json",
    "ftc_endorsements": "rules-ftc-endorsements.json",
    "ftc-dark-patterns": "rules-ftc-dark-patterns.json",
    "ftc_dark_patterns": "rules-ftc-dark-patterns.json",
    "hipaa": "rules-hipaa.json",
    "gdpr": "rules-gdpr.json",
    "sec-482": "rules-sec-482.json",
    "sec_482": "rules-sec-482.json",
    "sec-marketing": "rules-sec-marketing.json",
    "sec_marketing": "rules-sec-marketing.json",
    "ccpa": "rules-ccpa.json",
    "coppa": "rules-coppa.json",
    "can-spam": "rules-can-spam.json",
    "can_spam": "rules-can-spam.json",
}

SEVERITY_ORDER = {"critical": 0, "warning": 1, "info": 2}


def _slug_from_filename(filename: str) -> str:
    stem = Path(filename).stem
    return stem[len("rules-") :] if stem.startswith("rules-") else stem


def load_rules(
    rules_dir: Path, frameworks: list[str] | None = None
) -> list[dict[str, Any]]:
    if not rules_dir.is_dir():
        raise FileNotFoundError(f"Rules directory not found: {rules_dir}")

    if frameworks:
        selected_files: list[Path] = []
        for raw in frameworks:
            key = raw.strip().lower()
            if not key:
                continue
            fname = FRAMEWORK_ALIASES.get(key)
            if not fname:
                candidate = f"rules-{key}.json"
                if (rules_dir / candidate).is_file():
                    fname = candidate
                else:
                    raise ValueError(
                        f"Unknown framework '{raw}'. Valid options: "
                        + ", ".join(sorted({v[6:-5] for v in FRAMEWORK_ALIASES.values()}))
                    )
            path = rules_dir / fname
            if path not in selected_files:
                selected_files.append(path)
    else:
        selected_files = sorted(rules_dir.glob("rules-*.json"))

    all_rules: list[dict[str, Any]] = []
    for path in selected_files:
        data = json.loads(path.read_text(encoding="utf-8"))
        if not isinstance(data, list):
            raise ValueError(f"Expected JSON array in {path.name}")
        slug = _slug_from_filename(path.name)
        for item in data:
            rule = dict(item)
            rule["_file"] = path.name
            rule["_slug"] = slug
            all_rules.append(rule)
    return all_rules


def _is_structural(rule: dict[str, Any]) -> bool:
    tags = rule.get("metadata", {}).get("tags") or []
    return any(str(t).lower() == "structural" for t in tags)


def cmd_summary(args: argparse.Namespace) -> int:
    rules = load_rules(Path(args.rules_dir))
    by_file = Counter(r["_slug"] for r in rules)
    by_sev = Counter(str(r.get("severity", "unknown")).lower() for r in rules)
    by_det = Counter(str(r.get("detection", {}).get("type", "unknown")).lower() for r in rules)
    structural_count = sum(1 for r in rules if _is_structural(r))

    payload = {
        "total_files": len(by_file),
        "total_rules": len(rules),
        "structural_rules": structural_count,
        "by_framework": dict(sorted(by_file.items())),
        "by_severity": dict(sorted(by_sev.items(), key=lambda kv: SEVERITY_ORDER.get(kv[0], 99))),
        "by_detection_type": dict(sorted(by_det.items())),
    }
    if args.json:
        print(json.dumps(payload, ensure_ascii=False, indent=2))
        return 0

    print(f"Total rulebooks: {payload['total_files']} | Total rules: {payload['total_rules']} | Structural: {structural_count}")
    print("\nBy framework:")
    for fw, cnt in payload["by_framework"].items():
        print(f"  - {fw:20s} {cnt:3d}")
    print("\nBy severity:")
    for sev, cnt in payload["by_severity"].items():
        print(f"  - {sev:20s} {cnt:3d}")
    print("\nBy detection type:")
    for det, cnt in payload["by_detection_type"].items():
        print(f"  - {det:20s} {cnt:3d}")
    return 0


def cmd_list(args: argparse.Namespace) -> int:
    fw_list = [x.strip() for x in args.framework.split(",")] if args.framework else None
    rules = load_rules(Path(args.rules_dir), fw_list)

    if args.severity:
        target_sev = args.severity.strip().lower()
        rules = [r for r in rules if str(r.get("severity", "")).lower() == target_sev]
    if args.tag:
        target_tag = args.tag.strip().lower()
        rules = [
            r
            for r in rules
            if any(str(t).lower() == target_tag for t in (r.get("metadata", {}).get("tags") or []))
        ]
    if args.detection:
        target_det = args.detection.strip().lower()
        rules = [
            r
            for r in rules
            if str(r.get("detection", {}).get("type", "")).lower() == target_det
        ]

    rules.sort(key=lambda r: (r["_slug"], SEVERITY_ORDER.get(str(r.get("severity", "")).lower(), 99), str(r.get("id", ""))))

    if args.json:
        out = [
            {
                "id": r.get("id"),
                "framework": r["_slug"],
                "severity": r.get("severity"),
                "detection_type": r.get("detection", {}).get("type"),
                "title": r.get("title"),
                "structural": _is_structural(r),
            }
            for r in rules
        ]
        print(json.dumps(out, ensure_ascii=False, indent=2))
        return 0

    print(f"Matched {len(rules)} rules:")
    for r in rules:
        det_type = r.get("detection", {}).get("type", "?")
        struct_flag = " [structural]" if _is_structural(r) else ""
        print(
            f"  [{r.get('severity', '?').upper():8s}] {r.get('id', '?'):28s} "
            f"({det_type:7s}) {r.get('title', '')}{struct_flag}"
        )
    return 0


def cmd_explain(args: argparse.Namespace) -> int:
    rules = load_rules(Path(args.rules_dir))
    target = args.id.strip().lower()
    matched = [r for r in rules if str(r.get("id", "")).lower() == target]
    if not matched:
        print(f"Rule ID not found: {args.id}", file=sys.stderr)
        return 1

    rule = matched[0]
    if args.json:
        clean = {k: v for k, v in rule.items() if not k.startswith("_")}
        print(json.dumps(clean, ensure_ascii=False, indent=2))
        return 0

    src = rule.get("source") or {}
    det = rule.get("detection") or {}
    rem = rule.get("remediation") or {}
    meta = rule.get("metadata") or {}

    print(f"ID:           {rule.get('id')}")
    print(f"Framework:    {rule.get('framework')} ({rule['_slug']})")
    print(f"Title:        {rule.get('title')}")
    print(f"Severity:     {rule.get('severity')} | Version: {rule.get('version')}")
    print(f"Detection:    {det.get('type')} (patterns={len(det.get('patterns') or [])}, keywords={len(det.get('keywords') or [])})")
    print(f"Tags:         {', '.join(meta.get('tags') or [])}")
    print(f"Jurisdiction: {meta.get('jurisdiction', '')}")
    print(f"\nSummary:\n  {rule.get('summary', '')}")
    print(f"\nRationale:\n  {rule.get('rationale', '')}")
    print(f"\nRemediation Guidance:\n  {rem.get('guidance', '')}")
    print(f"\nSource:\n  Citation: {src.get('citation', '')}\n  URL:      {src.get('source_url', '')}")
    return 0


def _snippet(text: str, start: int, end: int, radius: int = 55) -> str:
    lo = max(0, start - radius)
    hi = min(len(text), end + radius)
    raw = text[lo:hi].replace("\n", " ").replace("\r", " ")
    raw = re.sub(r"\s+", " ", raw).strip()
    return ("..." if lo > 0 else "") + raw + ("..." if hi < len(text) else "")


def _scan_text(
    text: str,
    rules: list[dict[str, Any]],
    include_structural: bool,
) -> tuple[list[dict[str, Any]], list[dict[str, Any]], int]:
    findings: list[dict[str, Any]] = []
    ai_only_rules: list[dict[str, Any]] = []
    skipped_structural = 0

    lower_text = text.lower()

    for rule in rules:
        if not include_structural and _is_structural(rule):
            skipped_structural += 1
            continue

        det = rule.get("detection") or {}
        det_type = str(det.get("type", "")).lower()

        if det_type == "ai-only":
            ai_only_rules.append(
                {
                    "id": rule.get("id"),
                    "framework": rule["_slug"],
                    "severity": rule.get("severity"),
                    "title": rule.get("title"),
                }
            )
            continue

        matched_triggers: list[dict[str, str]] = []

        for pat in det.get("patterns") or []:
            try:
                m = re.search(pat, text, flags=re.IGNORECASE | re.MULTILINE)
            except re.error:
                continue
            if m:
                matched_triggers.append(
                    {
                        "kind": "regex",
                        "trigger": pat,
                        "match": m.group(0),
                        "snippet": _snippet(text, m.start(), m.end()),
                    }
                )
                if len(matched_triggers) >= 3:
                    break

        if len(matched_triggers) < 3:
            for kw in det.get("keywords") or []:
                kw_str = str(kw).strip()
                if not kw_str:
                    continue
                idx = lower_text.find(kw_str.lower())
                if idx != -1:
                    matched_triggers.append(
                        {
                            "kind": "keyword",
                            "trigger": kw_str,
                            "match": text[idx : idx + len(kw_str)],
                            "snippet": _snippet(text, idx, idx + len(kw_str)),
                        }
                    )
                    if len(matched_triggers) >= 3:
                        break

        if matched_triggers:
            src = rule.get("source") or {}
            rem = rule.get("remediation") or {}
            findings.append(
                {
                    "id": rule.get("id"),
                    "framework": rule["_slug"],
                    "severity": rule.get("severity"),
                    "title": rule.get("title"),
                    "detection_type": det_type,
                    "triggers": matched_triggers,
                    "remediation": rem.get("guidance", ""),
                    "citation": src.get("citation", ""),
                    "source_url": src.get("source_url", ""),
                }
            )

    findings.sort(
        key=lambda f: (
            SEVERITY_ORDER.get(str(f.get("severity", "")).lower(), 99),
            str(f.get("framework", "")),
            str(f.get("id", "")),
        )
    )
    return findings, ai_only_rules, skipped_structural


def cmd_prescan(args: argparse.Namespace) -> int:
    fw_list = [x.strip() for x in args.frameworks.split(",")] if args.frameworks else None
    rules = load_rules(Path(args.rules_dir), fw_list)

    targets: list[Path] = []
    if args.input:
        p = Path(args.input)
        if not p.is_file():
            print(f"Input file not found: {p}", file=sys.stderr)
            return 1
        targets.append(p)
    elif args.dir:
        d = Path(args.dir)
        if not d.is_dir():
            print(f"Input directory not found: {d}", file=sys.stderr)
            return 1
        for ext in ("*.md", "*.txt", "*.html", "*.htm"):
            targets.extend(sorted(d.rglob(ext)))
    else:
        print("Provide --input <file> or --dir <dir>", file=sys.stderr)
        return 1

    if not targets:
        print("No supported text files found to scan.", file=sys.stderr)
        return 1

    report: list[dict[str, Any]] = []
    for path in targets:
        content = path.read_text(encoding="utf-8", errors="replace")
        findings, ai_only, skipped = _scan_text(
            content, rules, include_structural=args.include_structural
        )
        report.append(
            {
                "file": path.name,
                "rules_loaded": len(rules),
                "skipped_structural": skipped,
                "deterministic_hits": len(findings),
                "ai_only_pending_review": len(ai_only),
                "findings": findings,
                "ai_only_rules": ai_only,
            }
        )

    if args.json:
        print(json.dumps(report, ensure_ascii=False, indent=2))
        return 0

    for item in report:
        print(
            f"=== File: {item['file']} | Loaded: {item['rules_loaded']} | "
            f"Hits: {item['deterministic_hits']} | Skipped structural: {item['skipped_structural']} | "
            f"AI-only pending: {item['ai_only_pending_review']} ==="
        )
        for idx, f in enumerate(item["findings"], 1):
            print(
                f"\n{idx}. [{str(f['severity']).upper()}] {f['id']} ({f['framework']}) — {f['title']}"
            )
            for t in f["triggers"]:
                print(f"   - {t['kind']}: {t['match']!r} | context: {t['snippet']}")
            if f["citation"]:
                print(f"   - Citation: {f['citation']}")
            if f["source_url"]:
                print(f"   - URL:      {f['source_url']}")
            if f["remediation"]:
                print(f"   - Fix:      {f['remediation']}")
        if item["ai_only_rules"]:
            ids = ", ".join(r["id"] for r in item["ai_only_rules"][:15])
            suffix = (
                f" ... (+{len(item['ai_only_rules']) - 15} more)"
                if len(item["ai_only_rules"]) > 15
                else ""
            )
            print(f"\nAI-only rules requiring manual/LLM semantic check ({len(item['ai_only_rules'])}): {ids}{suffix}")
    return 0


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(
        description="Overseas marketing & privacy compliance rulebook query and deterministic prescan tool."
    )
    parser.add_argument(
        "--rules-dir",
        default=str(DEFAULT_RULES_DIR),
        help="Path to directory containing rules-*.json files.",
    )
    sub = parser.add_subparsers(dest="command", required=True)

    p_sum = sub.add_parser("summary", help="Show rulebook counts by framework, severity, and detection type.")
    p_sum.add_argument("--json", action="store_true", help="Output JSON.")
    p_sum.set_defaults(func=cmd_summary)

    p_list = sub.add_parser("list", help="List rules filtered by framework, severity, tag, or detection type.")
    p_list.add_argument("--framework", help="Comma-separated framework slugs (e.g., ftc-claims,gdpr).")
    p_list.add_argument("--severity", help="Filter by severity: critical, warning, info.")
    p_list.add_argument("--tag", help="Filter by metadata tag (e.g., structural, health, pricing).")
    p_list.add_argument("--detection", help="Filter by detection type: hybrid, keyword, ai-only.")
    p_list.add_argument("--json", action="store_true", help="Output JSON.")
    p_list.set_defaults(func=cmd_list)

    p_exp = sub.add_parser("explain", help="Show full details, rationale, remediation, and citation for one rule ID.")
    p_exp.add_argument("--id", required=True, help="Exact rule ID (e.g., ftc-claims-001).")
    p_exp.add_argument("--json", action="store_true", help="Output JSON.")
    p_exp.set_defaults(func=cmd_explain)

    p_scan = sub.add_parser("prescan", help="Deterministically prescan text/markdown/HTML files against rule patterns and keywords.")
    p_scan.add_argument("--input", help="Single file path to scan.")
    p_scan.add_argument("--dir", help="Directory of .md/.txt/.html files to scan recursively.")
    p_scan.add_argument("--frameworks", help="Comma-separated framework slugs (default: all 10 rulebooks).")
    p_scan.add_argument(
        "--include-structural",
        action="store_true",
        help="Include rules tagged 'structural' (skipped by default for text-only prescans).",
    )
    p_scan.add_argument("--json", action="store_true", help="Output JSON.")
    p_scan.set_defaults(func=cmd_prescan)

    return parser


def main(argv: list[str] | None = None) -> int:
    parser = build_parser()
    args = parser.parse_args(argv)
    return int(args.func(args))


if __name__ == "__main__":
    raise SystemExit(main())
