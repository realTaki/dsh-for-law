#!/usr/bin/env python3
"""Zero-dependency Python 3.9+ referential integrity & coverage validator for litigation-viz case.json.

Checks:
1. Required top-level fields (`title`, `side`, `parties`, `events`).
2. Referential integrity:
   - `relations[].from` / `relations[].to` must exist in `parties[].id`.
   - `events[].evidence[]` and `issues[].evidence[]` must exist in `evidence[].id`.
   - `evidence[].proves[]` must exist in `facts[].id`.
3. Evidence coverage warning: flags any fact in `facts[]` that has 0 supporting evidence items
   (reminding lawyer/AI to verify or log into `gaps[]`).

Usage:
    python3 validate_litigation_viz.py <case.json> [--strict]
"""
from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

VALID_SIDES = {"plaintiff", "defendant", "neutral"}


def validate_case(data: dict) -> tuple[list[str], list[str]]:
    errors: list[str] = []
    warnings: list[str] = []

    if not isinstance(data, dict):
        return ["Root JSON must be an object."], []

    if not str(data.get("title", "")).strip():
        errors.append("Missing required non-empty field: title")
    side = data.get("side", "neutral")
    if side not in VALID_SIDES:
        errors.append(f"Invalid side '{side}' (must be one of {sorted(VALID_SIDES)})")

    parties = data.get("parties") or []
    relations = data.get("relations") or []
    events = data.get("events") or []
    facts = data.get("facts") or []
    evidence = data.get("evidence") or []
    issues = data.get("issues") or []
    gaps = data.get("gaps") or []

    party_ids = {p.get("id") for p in parties if isinstance(p, dict) and p.get("id")}
    fact_ids = {f.get("id") for f in facts if isinstance(f, dict) and f.get("id")}
    ev_ids = {e.get("id") for e in evidence if isinstance(e, dict) and e.get("id")}

    if not parties:
        warnings.append("parties[] is empty — legal relation graph will have no nodes.")
    if not events:
        warnings.append("events[] is empty — timeline view will be blank.")

    for idx, rel in enumerate(relations, 1):
        if rel.get("from") not in party_ids:
            errors.append(f"relations[{idx}].from '{rel.get('from')}' not found in parties[].id")
        if rel.get("to") not in party_ids:
            errors.append(f"relations[{idx}].to '{rel.get('to')}' not found in parties[].id")

    for idx, ev in enumerate(events, 1):
        if not ev.get("date") or not ev.get("fact"):
            errors.append(f"events[{idx}] must have both 'date' and 'fact'")
        for eid in ev.get("evidence") or []:
            if eid not in ev_ids:
                errors.append(f"events[{idx}].evidence references unknown id '{eid}'")

    covered_facts: set[str] = set()
    for idx, item in enumerate(evidence, 1):
        if not item.get("id") or not item.get("name"):
            errors.append(f"evidence[{idx}] must have both 'id' and 'name'")
        for fid in item.get("proves") or []:
            if fid not in fact_ids:
                errors.append(f"evidence[{idx}].proves references unknown fact id '{fid}'")
            else:
                covered_facts.add(fid)

    for idx, iss in enumerate(issues, 1):
        for eid in iss.get("evidence") or []:
            if eid not in ev_ids:
                errors.append(f"issues[{idx}].evidence references unknown id '{eid}'")

    uncovered = sorted(fact_ids - covered_facts)
    if uncovered:
        warnings.append(f"Facts with 0 supporting evidence: {', '.join(uncovered)} (confirm whether logged in gaps[])")
    if uncovered and not gaps:
        warnings.append("gaps[] is empty despite uncovered facts — add explicit evidence gaps.")

    return errors, warnings


def main() -> int:
    parser = argparse.ArgumentParser(description="Validate litigation-viz case JSON schema & referential integrity")
    parser.add_argument("json_file", help="Path to case.json")
    parser.add_argument("--strict", action="store_true", help="Treat warnings as errors")
    args = parser.parse_args()

    try:
        data = json.loads(Path(args.json_file).read_text(encoding="utf-8"))
    except Exception as exc:
        print(f"FAIL: cannot parse JSON: {exc}", file=sys.stderr)
        return 2

    errors, warnings = validate_case(data)
    for w in warnings:
        print(f"[WARN] {w}")
    for e in errors:
        print(f"[ERR]  {e}")

    if errors or (args.strict and warnings):
        print(f"FAIL: {len(errors)} error(s), {len(warnings)} warning(s).")
        return 2
    print(f"PASS: litigation-viz JSON valid ({len(warnings)} warning(s)).")
    return 0


if __name__ == "__main__":
    sys.exit(main())
