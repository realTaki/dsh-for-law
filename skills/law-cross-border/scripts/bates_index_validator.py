#!/usr/bin/env python3
"""Relativity Bates/Document ID extractor & deposition outline validator.

Compatible with macOS system Python 3.9+.
- `extract`: Extracts bottom-right numeric Document IDs from Relativity PDFs
  (applying the smaller-number rule when two numbers appear). Requires `pdfplumber`.
- `validate-outline`: Zero-dependency validator for drafted Markdown deposition
  outlines. Verifies ascending numeric Document ID order, no duplicate/merged IDs,
  and mandatory Reason + Quote + Source fields under every question.
"""
from __future__ import annotations

import argparse
import json
import re
from pathlib import Path
from typing import Any, Dict, List, Optional, Sequence


def extract_numeric_candidates(text: str, min_digits: int = 3) -> List[int]:
    if not text:
        return []
    return [int(m) for m in re.findall(rf"\d{{{min_digits},}}", text)]


def select_document_id(candidates: Sequence[int]) -> Optional[int]:
    """Smaller-number rule: if multiple IDs appear in bottom-right corner, pick min."""
    return min(candidates) if candidates else None


def resolve_pdf_files(inputs: Sequence[str], pattern: str, recurse: bool) -> List[Path]:
    files: List[Path] = []
    seen = set()
    for raw in inputs:
        path = Path(raw)
        if path.is_file():
            if path.suffix.lower() != ".pdf":
                raise ValueError(f"Input is not a PDF: {path}")
            resolved = path.resolve()
            if resolved not in seen:
                seen.add(resolved)
                files.append(resolved)
        elif path.is_dir():
            iterator = path.rglob(pattern) if recurse else path.glob(pattern)
            for candidate in iterator:
                if candidate.is_file() and candidate.suffix.lower() == ".pdf":
                    resolved = candidate.resolve()
                    if resolved not in seen:
                        seen.add(resolved)
                        files.append(resolved)
        else:
            raise FileNotFoundError(f"Input path not found: {path}")
    files.sort()
    return files


def run_extract(args: argparse.Namespace) -> int:
    if not (0 < args.corner_width_ratio <= 1 and 0 < args.corner_height_ratio <= 1):
        raise SystemExit("Corner ratios must be in (0, 1].")

    try:
        import pdfplumber  # type: ignore
    except ImportError as exc:
        raise SystemExit(
            "Missing optional dependency: pdfplumber. Install with: python3 -m pip install --user pdfplumber"
        ) from exc

    pdf_files = resolve_pdf_files(args.input, args.pattern, args.recurse)
    if not pdf_files:
        raise SystemExit("No PDF files found for provided --input values.")

    pages: List[Dict[str, Any]] = []
    for pdf_path in pdf_files:
        with pdfplumber.open(pdf_path) as pdf:
            for idx, page in enumerate(pdf.pages, start=1):
                if args.max_pages > 0 and idx > args.max_pages:
                    break
                width = float(page.width)
                height = float(page.height)
                x0 = max(0.0, width * (1.0 - args.corner_width_ratio))
                top = max(0.0, height * (1.0 - args.corner_height_ratio))
                corner_text = (page.crop((x0, top, width, height)).extract_text() or "").strip()
                candidates = extract_numeric_candidates(corner_text, args.id_min_digits)
                pages.append(
                    {
                        "pdf_file": str(pdf_path),
                        "pdf_name": pdf_path.name,
                        "page_number": idx,
                        "selected_document_id": select_document_id(candidates),
                        "document_id_candidates": candidates,
                        "bottom_right_text": corner_text,
                        "page_text": (page.extract_text() or "").strip(),
                    }
                )

    missing_count = sum(1 for row in pages if row["selected_document_id"] is None)
    result = {
        "pdf_count": len(pdf_files),
        "page_count": len(pages),
        "missing_document_id_pages": missing_count,
        "selection_rule": "Smaller numeric value when multiple IDs appear in bottom-right corner.",
        "pages": pages,
    }

    out_path = Path(args.output)
    out_path.parent.mkdir(parents=True, exist_ok=True)
    out_path.write_text(
        json.dumps(result, ensure_ascii=False, indent=2 if args.pretty else None),
        encoding="utf-8",
    )
    print(f"Wrote {len(pages)} pages to {out_path} (missing Doc IDs: {missing_count})")
    return 0


def validate_outline_markdown(text: str) -> Dict[str, Any]:
    lines = text.splitlines()
    doc_sections: List[Dict[str, Any]] = []
    current_doc: Optional[Dict[str, Any]] = None
    current_q: Optional[Dict[str, Any]] = None

    doc_re = re.compile(r"^##\s+Document\s+ID\s+(.+?)\s*$", re.IGNORECASE)
    q_re = re.compile(r"^###\s+Question\s+(\d+)\b", re.IGNORECASE)

    errors: List[str] = []
    warnings: List[str] = []

    for lineno, line in enumerate(lines, start=1):
        m_doc = doc_re.match(line)
        if m_doc:
            raw_id = m_doc.group(1).strip()
            nums = re.findall(r"\d+", raw_id)
            if len(nums) > 1:
                errors.append(
                    f"Line {lineno}: Document ID heading '{raw_id}' appears to merge multiple IDs."
                )
            numeric_id = int(nums[0]) if len(nums) == 1 else None
            if numeric_id is None and "<" in raw_id:
                warnings.append(f"Line {lineno}: Unfilled Document ID placeholder '{raw_id}'.")
            current_doc = {
                "line": lineno,
                "raw_id": raw_id,
                "numeric_id": numeric_id,
                "questions": [],
            }
            doc_sections.append(current_doc)
            current_q = None
            continue

        m_q = q_re.match(line)
        if m_q:
            if current_doc is None:
                errors.append(f"Line {lineno}: Question found outside any '## Document ID' section.")
                continue
            current_q = {
                "line": lineno,
                "number": int(m_q.group(1)),
                "has_question": False,
                "has_reason": False,
                "has_quote": False,
                "has_source": False,
                "manual_quote_flag": False,
            }
            current_doc["questions"].append(current_q)
            continue

        if current_q is not None:
            lower = line.lower()
            if re.search(r"^\s*-\s*\*{0,2}question\*{0,2}\s*:", lower):
                current_q["has_question"] = True
            if "reason why we ask this question" in lower:
                current_q["has_reason"] = True
            if "quote from the document" in lower:
                current_q["has_quote"] = True
                if "no direct quote located" in lower:
                    current_q["manual_quote_flag"] = True
            if re.search(r"^\s*-\s*\*{0,2}source\*{0,2}\s*:", lower):
                current_q["has_source"] = True

    numeric_ids = [d["numeric_id"] for d in doc_sections if d["numeric_id"] is not None]
    if numeric_ids != sorted(numeric_ids):
        errors.append(f"Document IDs are not in ascending numeric order: {numeric_ids}")
    if len(numeric_ids) != len(set(numeric_ids)):
        errors.append(f"Duplicate Document ID sections found: {numeric_ids}")

    total_questions = 0
    manual_quote_count = 0
    for doc in doc_sections:
        if not doc["questions"]:
            warnings.append(f"Line {doc['line']}: Document ID {doc['raw_id']} has 0 questions.")
        for q in doc["questions"]:
            total_questions += 1
            if q["manual_quote_flag"]:
                manual_quote_count += 1
            missing_fields = [
                f
                for f, ok in [
                    ("Question", q["has_question"]),
                    ("Reason", q["has_reason"]),
                    ("Quote", q["has_quote"]),
                    ("Source", q["has_source"]),
                ]
                if not ok
            ]
            if missing_fields:
                errors.append(
                    f"Line {q['line']} (Doc {doc['raw_id']}, Q{q['number']}): Missing required field(s): {', '.join(missing_fields)}"
                )

    if not doc_sections:
        errors.append("No '## Document ID <ID>' sections found in outline.")

    return {
        "document_sections_count": len(doc_sections),
        "numeric_document_ids": numeric_ids,
        "total_questions": total_questions,
        "manual_verification_quotes": manual_quote_count,
        "errors": errors,
        "warnings": warnings,
        "passed": len(errors) == 0,
    }


def main() -> int:
    parser = argparse.ArgumentParser(
        description="Relativity Bates/Document ID extractor & deposition outline validator"
    )
    sub = parser.add_subparsers(dest="command", required=True)

    p_ext = sub.add_parser("extract", help="Extract bottom-right Document IDs from Relativity PDFs")
    p_ext.add_argument("--input", action="append", required=True, help="PDF file or directory")
    p_ext.add_argument("--pattern", default="*.pdf", help="Glob pattern for directories")
    p_ext.add_argument("--recurse", action="store_true", help="Recurse into subdirectories")
    p_ext.add_argument("--output", required=True, help="Output JSON path")
    p_ext.add_argument("--corner-width-ratio", type=float, default=0.35)
    p_ext.add_argument("--corner-height-ratio", type=float, default=0.15)
    p_ext.add_argument("--id-min-digits", type=int, default=3)
    p_ext.add_argument("--max-pages", type=int, default=0)
    p_ext.add_argument("--pretty", action="store_true")

    p_val = sub.add_parser(
        "validate-outline", help="Validate drafted Markdown deposition outline structure"
    )
    p_val.add_argument("--input", required=True, help="Path to Markdown deposition outline")

    args = parser.parse_args()
    if args.command == "extract":
        return run_extract(args)

    text = Path(args.input).read_text(encoding="utf-8")
    report = validate_outline_markdown(text)
    print(json.dumps(report, ensure_ascii=False, indent=2))
    return 0 if report["passed"] else 1


if __name__ == "__main__":
    raise SystemExit(main())
