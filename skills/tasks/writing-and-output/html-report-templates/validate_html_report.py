#!/usr/bin/env python3
"""Static QA validator for single-file legal HTML reports.

Checks layout, table, TOC scroll-spy, responsive, and print invariants
so generated reports render cleanly inside DSH's right-side preview panel.
"""

from __future__ import annotations

import re
import sys
from pathlib import Path


def validate_html(path: Path) -> list[str]:
    errors: list[str] = []
    if not path.is_file():
        return [f"File not found: {path}"]

    text = path.read_text(encoding="utf-8", errors="replace")

    # 1. Self-contained basics
    if "<style" not in text:
        errors.append("Missing inline <style> block (HTML report must be self-contained).")
    if "<script" not in text:
        errors.append("Missing inline <script> block for TOC interaction and scroll-spy.")

    # 2. Prevent undefined documentation symbol leak (scRectTop bug)
    if re.search(r"\bscRectTop\b", text):
        errors.append("Found undefined symbol 'scRectTop' in JS (use scRect.top with root-scroller check).")

    # 3. Main grid panel must be shrinkable (min-width: 0)
    if not re.search(r"min-width\s*:\s*0", text):
        errors.append("Missing 'min-width: 0' on grid content panel (causes narrow-screen overflow).")

    # 4. Responsive <=960px must collapse grid AND hide .toc
    media_960 = re.search(r"@media\s*\(\s*max-width\s*:\s*960px\s*\)\s*\{(.*?)\n\s*\}", text, re.S)
    if not media_960:
        errors.append("Missing @media (max-width: 960px) responsive rule.")
    else:
        block = media_960.group(1)
        if "display: none" not in block and "display:none" not in block:
            errors.append("@media (max-width: 960px) must hide .toc.")
        if "grid-template-columns" not in block:
            errors.append("@media (max-width: 960px) must collapse grid-template-columns to single column.")
        if "gap" not in block:
            errors.append("@media (max-width: 960px) must reset gap to 0.")

    # 5. Anchor scroll-margin-top
    if "scroll-margin-top" not in text:
        errors.append("Missing 'scroll-margin-top' on anchored section/heading targets.")

    # 6. Table anti-patterns
    if "<table" in text:
        if "table-wrap" not in text or "overflow-x" not in text:
            errors.append("Tables must be wrapped in a horizontally scrollable '.table-wrap' container.")
        if re.search(r"border-collapse\s*:\s*collapse", text):
            errors.append("Table anti-pattern: found 'border-collapse: collapse' (use 'separate' with cell corner radii).")
        if re.search(r"tr:last-child\s+td\s*\{[^}]*border-bottom\s*:\s*none", text):
            errors.append("Table anti-pattern: 'tr:last-child td { border-bottom: none }' breaks bottom border.")
        if re.search(r"(th|td):last-child\s*\{[^}]*border-right\s*:\s*none", text):
            errors.append("Table anti-pattern: ':last-child { border-right: none }' breaks right corner.")

    # 7. Long URL wrapping
    if "overflow-wrap" not in text and "word-break" not in text:
        errors.append("Missing 'overflow-wrap: anywhere' / 'word-break: break-word' for links.")

    # 8. Print rules
    if "@media print" not in text:
        errors.append("Missing '@media print' rules.")
    elif "print-color-adjust" not in text:
        errors.append("@media print should include 'print-color-adjust: exact' for cover/table headers.")

    # 9. TOC interaction invariants
    if "preventDefault" not in text:
        errors.append("TOC click handler should call preventDefault() + scrollIntoView() to avoid blank preview navigation.")
    if "scrollend" not in text:
        errors.append("TOC scroll-spy should unlock on 'scrollend' (plus gesture and timeout fallback).")

    # 10. Unreplaced template placeholders check (warn only if invoked with --strict-placeholders)
    return errors


def main() -> int:
    if len(sys.argv) < 2:
        print("Usage: python3 validate_html_report.py <report.html> [--strict-placeholders]")
        return 2

    target = Path(sys.argv[1])
    strict = "--strict-placeholders" in sys.argv[2:]
    errors = validate_html(target)

    if strict and target.is_file():
        text = target.read_text(encoding="utf-8", errors="replace")
        leftovers = re.findall(r"\{\{[^}]+\}\}", text)
        if leftovers:
            errors.append(f"Unreplaced placeholders found ({len(leftovers)}): {leftovers[:5]}")

    if errors:
        print(f"FAIL ({len(errors)} issue(s)) in {target}:")
        for err in errors:
            print(f"  - {err}")
        return 1

    print(f"PASS: {target} passed all legal HTML report static QA checks.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
