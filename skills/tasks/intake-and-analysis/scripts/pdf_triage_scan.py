#!/usr/bin/env python3
"""Deterministic batch PDF triage scanner for legal matter intake (Python 3.9+).

Inspired by MIT-licensed ByronLeeeee/dsh-legal-dashboard PDF classification workflow.
Classifies every PDF in a matter directory into:
- text_pdf     : Extractable text on >= 80% of sampled pages (ready for direct text parsing)
- scanned_pdf  : Almost no extractable text (< 20% pages) -> requires OCR workflow (with user approval)
- hybrid_pdf   : Mix of text pages and scanned/image pages -> partial OCR required
- needs_review : Encrypted, corrupted, or unreadable PDF -> manual check required

Uses `pypdf` if available; falls back cleanly to zero-dependency binary PDF stream heuristics.
"""

from __future__ import annotations

import argparse
import hashlib
import json
import re
import sys
from pathlib import Path
from typing import Any


def sha256_file(path: Path) -> str:
    h = hashlib.sha256()
    with path.open("rb") as fh:
        for chunk in iter(lambda: fh.read(65536), b""):
            h.update(chunk)
    return h.hexdigest()


def inspect_with_pypdf(path: Path, max_pages: int) -> dict[str, Any]:
    from pypdf import PdfReader

    reader = PdfReader(str(path))
    if reader.is_encrypted:
        return {
            "classification": "needs_review",
            "reason": "encrypted_pdf",
            "page_count": len(reader.pages),
            "sampled_pages": 0,
            "text_pages": 0,
            "avg_chars_per_page": 0.0,
            "engine": "pypdf",
        }

    total = len(reader.pages)
    sample_n = min(total, max_pages)
    text_pages = 0
    total_chars = 0
    for i in range(sample_n):
        txt = (reader.pages[i].extract_text() or "").strip()
        c = len(re.sub(r"\s+", "", txt))
        total_chars += c
        if c >= 30:
            text_pages += 1

    ratio = (text_pages / sample_n) if sample_n > 0 else 0.0
    avg_chars = round(total_chars / sample_n, 1) if sample_n > 0 else 0.0

    if total == 0:
        cls = "needs_review"
    elif ratio >= 0.8:
        cls = "text_pdf"
    elif ratio <= 0.2 and avg_chars < 20:
        cls = "scanned_pdf"
    else:
        cls = "hybrid_pdf"

    return {
        "classification": cls,
        "reason": "ok",
        "page_count": total,
        "sampled_pages": sample_n,
        "text_pages": text_pages,
        "avg_chars_per_page": avg_chars,
        "engine": "pypdf",
    }


def inspect_heuristic(path: Path) -> dict[str, Any]:
    raw = path.read_bytes()
    if not raw.startswith(b"%PDF-"):
        return {
            "classification": "needs_review",
            "reason": "invalid_pdf_header",
            "page_count": 0,
            "sampled_pages": 0,
            "text_pages": 0,
            "avg_chars_per_page": 0.0,
            "engine": "heuristic",
        }
    if b"/Encrypt" in raw:
        return {
            "classification": "needs_review",
            "reason": "encrypted_pdf",
            "page_count": 0,
            "sampled_pages": 0,
            "text_pages": 0,
            "avg_chars_per_page": 0.0,
            "engine": "heuristic",
        }

    pages = len(re.findall(rb"/Type\s*/Page\b", raw))
    has_font = bool(re.search(rb"/Font\b|/ToUnicode\b", raw))
    has_text_ops = len(re.findall(rb"\b(?:Tj|TJ)\b", raw))
    has_image = len(re.findall(rb"/Subtype\s*/Image\b", raw))

    if has_font and has_text_ops >= max(1, pages):
        cls = "hybrid_pdf" if has_image >= max(2, pages) else "text_pdf"
    elif has_image > 0 and has_text_ops == 0:
        cls = "scanned_pdf"
    elif has_font or has_text_ops > 0:
        cls = "hybrid_pdf"
    else:
        cls = "needs_review"

    return {
        "classification": cls,
        "reason": "heuristic_stream_scan",
        "page_count": pages,
        "sampled_pages": pages,
        "text_pages": pages if cls == "text_pdf" else 0,
        "avg_chars_per_page": -1.0,
        "engine": "heuristic",
    }


def scan_pdf(path: Path, max_pages: int) -> dict[str, Any]:
    try:
        info = inspect_with_pypdf(path, max_pages)
    except ImportError:
        info = inspect_heuristic(path)
    except Exception as exc:
        info = {
            "classification": "needs_review",
            "reason": f"parse_error: {exc}",
            "page_count": 0,
            "sampled_pages": 0,
            "text_pages": 0,
            "avg_chars_per_page": 0.0,
            "engine": "fallback",
        }

    return {
        "file": str(path),
        "size_bytes": path.stat().st_size,
        "sha256": sha256_file(path),
        **info,
    }


def main() -> int:
    parser = argparse.ArgumentParser(description="Batch triage PDFs into text / scanned / hybrid / needs_review.")
    parser.add_argument("--dir", required=True, help="Matter directory to recursively scan for PDFs.")
    parser.add_argument("--max-sample-pages", type=int, default=20, help="Max pages sampled per PDF (default: 20).")
    args = parser.parse_args()

    root = Path(args.dir).expanduser().resolve()
    if not root.is_dir():
        print(f"ERROR: directory not found -> {root}", file=sys.stderr)
        return 2

    pdfs = sorted(p for p in root.rglob("*.pdf") if p.is_file() and not p.name.startswith("."))
    items = [scan_pdf(p, args.max_sample_pages) for p in pdfs]
    counts = {"text_pdf": 0, "scanned_pdf": 0, "hybrid_pdf": 0, "needs_review": 0}
    for it in items:
        counts[it["classification"]] = counts.get(it["classification"], 0) + 1

    out = {
        "root": str(root),
        "total_pdfs": len(items),
        "summary": counts,
        "ocr_candidates": [it["file"] for it in items if it["classification"] in ("scanned_pdf", "hybrid_pdf")],
        "items": items,
    }
    print(json.dumps(out, ensure_ascii=False, indent=2))
    return 0


if __name__ == "__main__":
    sys.exit(main())
