#!/usr/bin/env python3
"""Deterministic validator for Deposition Question Outlines (Python 3.9+, zero-dep).

Enforces required output rules:
1. Document ID sections exist and are in strict ascending numeric order (no merged IDs).
2. Every numbered question under a Document ID section includes both:
   - 'Reason why we ask this question'
   - 'Quote from the document to use in deposition in case the opponent party denies'
3. Every quote includes a quoted string ("...") and a page reference (e.g., p. 1 / page 1).
"""

from __future__ import annotations

import argparse
import json
import re
import sys
from pathlib import Path
from typing import Any

DOC_HEADER_RE = re.compile(r"^##\s+Document ID:\s*(.+?)\s*$")
QUESTION_RE = re.compile(r"^\s*(\d+)\.\s+\*\*Question\*\*:\s*(.+)$")
REASON_RE = re.compile(r"Reason why we ask this question", re.I)
QUOTE_RE = re.compile(r"Quote from the document to use in deposition", re.I)
PAGE_REF_RE = re.compile(r"\b(?:p\.|pp\.|page)\s*\d+", re.I)


def validate_outline(text: str) -> dict[str, Any]:
    errors: list[str] = []
    warnings: list[str] = []

    lines = text.splitlines()
    doc_sections: list[tuple[str, int, list[str]]] = []
    current_id: str | None = None
    current_line = 0
    current_buf: list[str] = []

    for idx, line in enumerate(lines, 1):
        m = DOC_HEADER_RE.match(line)
        if m:
            if current_id is not None:
                doc_sections.append((current_id, current_line, current_buf))
            current_id = m.group(1).strip()
            current_line = idx
            current_buf = []
        elif current_id is not None:
            current_buf.append(line)

    if current_id is not None:
        doc_sections.append((current_id, current_line, current_buf))

    if not doc_sections:
        errors.append("NO_DOCUMENT_ID_SECTIONS: Expected '## Document ID: <number>' headings.")

    prev_num: int | None = None
    total_questions = 0

    for raw_id, line_no, body_lines in doc_sections:
        # Check single numeric ID (detect merged IDs like '1001, 1002' or '1001-1002')
        if not re.fullmatch(r"\d+", raw_id):
            errors.append(
                f"INVALID_OR_MERGED_DOC_ID (line {line_no}): '{raw_id}' must be a single numeric Document ID."
            )
        else:
            num = int(raw_id)
            if prev_num is not None and num <= prev_num:
                errors.append(
                    f"DOC_ID_NOT_ASCENDING (line {line_no}): Document ID {num} is not strictly greater than previous {prev_num}."
                )
            prev_num = num

        # Split questions inside section
        q_blocks: list[tuple[str, list[str]]] = []
        cur_q: str | None = None
        cur_q_lines: list[str] = []
        for bl in body_lines:
            qm = QUESTION_RE.match(bl)
            if qm:
                if cur_q is not None:
                    q_blocks.append((cur_q, cur_q_lines))
                cur_q = qm.group(1)
                cur_q_lines = [bl]
            elif cur_q is not None:
                cur_q_lines.append(bl)
        if cur_q is not None:
            q_blocks.append((cur_q, cur_q_lines))

        if not q_blocks:
            warnings.append(f"EMPTY_DOC_SECTION (line {line_no}): Document ID {raw_id} has no numbered questions.")

        for q_num, q_lines in q_blocks:
            total_questions += 1
            block_text = "\n".join(q_lines)
            if not REASON_RE.search(block_text):
                errors.append(f"MISSING_REASON (Doc {raw_id} Q{q_num}): missing 'Reason why we ask this question'.")
            if not QUOTE_RE.search(block_text):
                errors.append(f"MISSING_QUOTE (Doc {raw_id} Q{q_num}): missing 'Quote from the document to use in deposition'.")
            else:
                if '"' not in block_text and "“" not in block_text:
                    warnings.append(f"QUOTE_MISSING_MARKS (Doc {raw_id} Q{q_num}): verbatim quote should be enclosed in quotation marks.")
                if not PAGE_REF_RE.search(block_text):
                    warnings.append(f"QUOTE_MISSING_PAGE_REF (Doc {raw_id} Q{q_num}): quote should cite source page number (e.g., p. 1).")

    return {
        "status": "PASS" if not errors else "FAIL",
        "document_sections": len(doc_sections),
        "total_questions": total_questions,
        "errors": errors,
        "warnings": warnings,
    }


def main() -> int:
    parser = argparse.ArgumentParser(description="Validate Deposition Question Outline Markdown")
    parser.add_argument("--input", required=True, help="Path to deposition outline Markdown file")
    args = parser.parse_args()
    text = Path(args.input).read_text(encoding="utf-8")
    report = validate_outline(text)
    print(json.dumps(report, ensure_ascii=False, indent=2))
    return 0 if report["status"] == "PASS" else 1


if __name__ == "__main__":
    sys.exit(main())
