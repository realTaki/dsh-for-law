#!/usr/bin/env python3
"""Deterministic sanctions screening name-variant builder and false-positive checker.

Supports:
  - variants: Mode A (full case/alias/subsidiary variants) vs Mode B (exact user names only)
  - check-fp: Rule-based false-positive triage for core vs generalized sanctions sources
"""

from __future__ import annotations

import argparse
import json
import pathlib
import sys
from typing import Any

CORE_SOURCES = {"ofac", "bis_csl", "dod_1260h", "sam", "fcc", "uk", "un"}
FP_PRONE_SOURCES = {"eu", "au", "ca"}
ISO_COUNTRY_CODES = {
    "US", "UK", "EU", "CN", "RU", "IR", "KP", "SY", "CU", "BY", "VE", "MM",
    "AU", "CA", "DE", "FR", "JP", "KR", "SG", "HK", "TW", "IN", "BR", "ZA",
}


def build_variants(
    names: list[str],
    exact_only: bool = False,
    aliases: list[str] | None = None,
    subsidiaries: list[str] | None = None,
) -> dict[str, Any]:
    cleaned = [n.strip() for n in names if n and n.strip()]
    if not cleaned:
        raise ValueError("At least one target name is required")

    if exact_only:
        deduped = list(dict.fromkeys(cleaned))
        return {
            "mode": "exact_user_set",
            "warning": "已启用用户指定名称集合模式，禁止自动扩展任何变体",
            "count": len(deduped),
            "variants": [{"term": t, "category": "user_exact"} for t in deduped],
        }

    variants: list[dict[str, str]] = []
    seen: set[str] = set()

    def add(term: str, category: str) -> None:
        t = term.strip()
        if t and t not in seen:
            seen.add(t)
            variants.append({"term": t, "category": category})

    for n in cleaned:
        add(n, "primary")
        if n.isascii():
            add(n.upper(), "ascii_upper")
            add(n.lower(), "ascii_lower")
            add(n.title(), "ascii_title")

    for a in aliases or []:
        add(a, "alias")
        if a.isascii():
            add(a.upper(), "alias_upper")
            add(a.lower(), "alias_lower")

    for s in subsidiaries or []:
        add(s, "subsidiary")

    return {
        "mode": "full_variants",
        "count": len(variants),
        "variants": variants,
    }


def triage_hit(hit: dict[str, Any]) -> dict[str, Any]:
    source = str(hit.get("source", "")).strip().lower()
    query_term = str(hit.get("query_term", "")).strip()
    matched_name = str(hit.get("matched_name", "")).strip()
    target_type = str(hit.get("target_type", "Entity")).strip().lower()
    matched_type = str(hit.get("matched_type", target_type)).strip().lower()
    os_corroborated = bool(hit.get("opensanctions_corroborated", False))
    regime_only = bool(hit.get("regime_list_only", False))

    reasons: list[str] = []
    if query_term.upper() in ISO_COUNTRY_CODES and len(query_term) <= 2:
        reasons.append(f"查询词 '{query_term}' 与 2 位 ISO 国家代码碰撞")
    if target_type and matched_type and target_type != matched_type:
        reasons.append(f"主体类型不匹配（目标={target_type} vs 命中={matched_type}）")
    if regime_only:
        reasons.append("仅命中泛化国别/制度列表（Regime List），非目标实体本身被列名")
    if source in FP_PRONE_SOURCES and not os_corroborated and not reasons:
        reasons.append(f"泛化源 ({source.upper()}) 命中但无 OpenSanctions 或核心清单交叉佐证")

    if reasons:
        verdict = "SUSPECTED_FALSE_POSITIVE"
    elif source in CORE_SOURCES:
        verdict = "CONFIRMED_HIT"
    else:
        verdict = "NEEDS_MANUAL_REVIEW"

    return {
        "source": source,
        "query_term": query_term,
        "matched_name": matched_name,
        "verdict": verdict,
        "reasons": reasons or ["核心官方源命中且主体类型一致"],
    }


def main() -> int:
    parser = argparse.ArgumentParser(description="Sanctions screening variant builder & false-positive checker")
    sub = parser.add_subparsers(dest="cmd", required=True)

    p_var = sub.add_parser("variants", help="Generate Mode A or Mode B search variants")
    p_var.add_argument("--names", nargs="+", required=True, help="Target name(s)")
    p_var.add_argument("--exact-only", action="store_true", help="Mode B: strictly use given names without expansion")
    p_var.add_argument("--aliases", nargs="*", default=[], help="Optional aliases / full names / pinyin")
    p_var.add_argument("--subsidiaries", nargs="*", default=[], help="Optional known subsidiaries")

    p_fp = sub.add_parser("check-fp", help="Run rule-based false-positive triage on JSON hits list")
    p_fp.add_argument("--input", type=pathlib.Path, required=True, help="JSON list of candidate hits")

    args = parser.parse_args()
    if args.cmd == "variants":
        res = build_variants(args.names, args.exact_only, args.aliases, args.subsidiaries)
    else:
        hits = json.loads(args.input.read_text(encoding="utf-8"))
        res = [triage_hit(h) for h in (hits if isinstance(hits, list) else [hits])]

    sys.stdout.write(json.dumps(res, ensure_ascii=False, indent=2) + "\n")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
