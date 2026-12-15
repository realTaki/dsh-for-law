#!/usr/bin/env python3
"""Deterministic validator & litigation-viz exporter for 7-step litigation evidence matrices.

Zero third-party dependencies; compatible with Python 3.9+.

Checks:
1. Timeline chronological order (detects date inversions).
2. Elements coverage (flags any core legal element lacking supporting evidence).
3. Orphan evidence detection (evidence not mapped to any element or issue).
4. Bad Facts stress-test completeness (warns if < 2 bad facts or missing mitigation).
5. Raw PII leak scan (unmasked 18-digit PRC ID numbers or 11-digit mobile numbers).
6. Optional --export-viz <out.json> to emit a JSON payload compatible with litigation-viz.
"""

from __future__ import annotations

import argparse
import json
import re
import sys
from pathlib import Path
from typing import Any

ID_CARD_RE = re.compile(r"(?<!\d)[1-9]\d{5}(?:19|20)\d{2}(?:0[1-9]|1[0-2])(?:0[1-9]|[12]\d|3[01])\d{3}[\dXx](?!\d)")
MOBILE_RE = re.compile(r"(?<!\d)1[3-9]\d{9}(?!\d)")


def validate_matrix(data: dict[str, Any]) -> dict[str, Any]:
    errors: list[str] = []
    warnings: list[str] = []

    case_title = str(data.get("case_title") or "").strip()
    if not case_title:
        errors.append("MISSING_CASE_TITLE: 'case_title' is required.")

    # 1. Timeline chronological check
    timeline = data.get("timeline", [])
    prev_date = ""
    for idx, ev in enumerate(timeline, 1):
        dt = str(ev.get("date") or "").strip()
        if not dt:
            errors.append(f"TIMELINE_MISSING_DATE: item #{idx} missing 'date'.")
            continue
        if prev_date and dt < prev_date:
            warnings.append(
                f"TIMELINE_OUT_OF_ORDER: item #{idx} date '{dt}' precedes previous '{prev_date}'."
            )
        prev_date = dt

    # 2. Evidence registry & Element mapping
    evidences = data.get("evidences", [])
    ev_ids = {str(e.get("id")).strip() for e in evidences if e.get("id")}
    mapped_ev_ids: set[str] = set()

    elements = data.get("elements", [])
    if not elements:
        errors.append("MISSING_ELEMENTS: 'elements' list cannot be empty.")

    unsupported_elements = []
    for idx, el in enumerate(elements, 1):
        name = str(el.get("name") or f"Element-{idx}")
        refs = [str(r).strip() for r in el.get("evidence_ids", []) if str(r).strip()]
        if not refs:
            unsupported_elements.append(name)
            errors.append(f"CRITICAL_GAP_NO_EVIDENCE: core element '{name}' has no mapped evidence_ids.")
        for r in refs:
            if r not in ev_ids:
                errors.append(f"BROKEN_EVIDENCE_REF: element '{name}' references unknown evidence id '{r}'.")
            else:
                mapped_ev_ids.add(r)

    orphan_evidences = sorted(ev_ids - mapped_ev_ids)
    for oid in orphan_evidences:
        warnings.append(f"ORPHAN_EVIDENCE: evidence '{oid}' is not mapped to any legal element.")

    # 3. Bad Facts completeness
    bad_facts = data.get("bad_facts", [])
    if len(bad_facts) < 2:
        warnings.append(
            f"INSUFFICIENT_BAD_FACTS: only {len(bad_facts)} bad fact(s) documented; recommend >= 3 for adversarial stress-testing."
        )
    for idx, bf in enumerate(bad_facts, 1):
        if not str(bf.get("mitigation") or "").strip():
            errors.append(f"BAD_FACT_NO_MITIGATION: bad_facts[{idx}] lacks 'mitigation' plan.")

    # 4. Raw PII scan across serialized JSON
    raw_text = json.dumps(data, ensure_ascii=False)
    id_hits = ID_CARD_RE.findall(raw_text)
    mob_hits = MOBILE_RE.findall(raw_text)
    if id_hits:
        warnings.append(f"UNMASKED_PII_ID_CARD: found {len(id_hits)} raw 18-digit ID number(s); mask before external sharing.")
    if mob_hits:
        warnings.append(f"UNMASKED_PII_MOBILE: found {len(mob_hits)} raw 11-digit mobile number(s); mask before external sharing.")

    passed = len(errors) == 0
    return {
        "status": "PASS" if passed else "FAIL",
        "case_title": case_title,
        "stats": {
            "timeline_events": len(timeline),
            "elements_total": len(elements),
            "elements_unsupported": len(unsupported_elements),
            "evidences_total": len(ev_ids),
            "orphan_evidences": len(orphan_evidences),
            "bad_facts_total": len(bad_facts),
        },
        "errors": errors,
        "warnings": warnings,
    }


def export_litigation_viz(data: dict[str, Any]) -> dict[str, Any]:
    """Convert 7-step matrix JSON into litigation-viz compatible 5-view JSON."""
    parties = data.get("parties", [])
    nodes = [
        {
            "id": p.get("id", f"P{i}"),
            "label": p.get("name", f"主体{i}"),
            "role": p.get("role", "other"),
        }
        for i, p in enumerate(parties, 1)
    ]
    edges = [
        {
            "from": r.get("from", ""),
            "to": r.get("to", ""),
            "label": r.get("label", ""),
        }
        for r in data.get("relationships", [])
    ]
    timeline = [
        {
            "date": ev.get("date", ""),
            "title": ev.get("title") or ev.get("description", "")[:24],
            "detail": ev.get("description", ""),
            "evidenceRefs": ev.get("evidence_ids", []),
        }
        for ev in data.get("timeline", [])
    ]
    evidence_matrix = [
        {
            "id": e.get("id", ""),
            "name": e.get("name", ""),
            "type": e.get("type", "书证"),
            "proves": e.get("proves", ""),
            "strength": e.get("strength", "中"),
        }
        for e in data.get("evidences", [])
    ]
    issues = [
        {
            "issue": el.get("name", ""),
            "rule": el.get("rule", ""),
            "ourPosition": el.get("our_position", ""),
            "counterPosition": el.get("counter_position", ""),
            "evidenceRefs": el.get("evidence_ids", []),
        }
        for el in data.get("elements", [])
    ]
    return {
        "title": data.get("case_title", "诉讼案件分析图谱"),
        "parties": nodes,
        "relationships": edges,
        "timeline": timeline,
        "evidenceMatrix": evidence_matrix,
        "issues": issues,
        "badFacts": data.get("bad_facts", []),
    }


def main() -> int:
    parser = argparse.ArgumentParser(description="Validate 7-step litigation evidence matrix JSON.")
    parser.add_argument("--input", required=True, help="Path to 7-step matrix JSON file")
    parser.add_argument("--export-viz", help="Optional output path for litigation-viz JSON")
    args = parser.parse_args()

    data = json.loads(Path(args.input).read_text(encoding="utf-8"))
    report = validate_matrix(data)
    if args.export_viz:
        viz = export_litigation_viz(data)
        Path(args.export_viz).write_text(json.dumps(viz, ensure_ascii=False, indent=2), encoding="utf-8")
        report["exported_viz_path"] = args.export_viz

    print(json.dumps(report, ensure_ascii=False, indent=2))
    return 0 if report["status"] == "PASS" else 1


if __name__ == "__main__":
    sys.exit(main())
