#!/usr/bin/env python3
"""Validate multi-contract tabular review JSON and export Excel (.xlsx) or CSV matrix.

Zero required third-party dependencies for validation & CSV export (macOS Python 3.9+).
When --output ends with .xlsx and `openpyxl` is installed, generates a two-sheet
Excel workbook ("Document Review" with hyperlinks, comments, and status fill + "Summary").
"""
from __future__ import annotations

import argparse
import csv
import datetime as dt
import json
from pathlib import Path
from typing import Any, Dict, List


def validate_extractions(payload: Dict[str, Any]) -> Dict[str, Any]:
    results = payload.get("results") or []
    columns: List[str] = []
    seen_cols = set()
    for doc in results:
        for ext in doc.get("extractions") or []:
            col = str(ext.get("column") or "").strip()
            if col and col not in seen_cols:
                seen_cols.add(col)
                columns.append(col)

    citation_errors: List[str] = []
    missing_col_warnings: List[str] = []
    not_found_count = 0
    total_cells = 0

    for doc in results:
        doc_name = doc.get("document") or "<unnamed>"
        ext_map = {str(e.get("column") or "").strip(): e for e in (doc.get("extractions") or [])}
        for col in columns:
            total_cells += 1
            if col not in ext_map:
                missing_col_warnings.append(f"{doc_name}: missing column '{col}'")
                continue
            item = ext_map[col]
            val = str(item.get("value") or "").strip()
            quote = str(item.get("quote") or "").strip()
            page = item.get("page")
            if val.lower() in {"not found", "n/a", "unreadable", ""}:
                not_found_count += 1
            else:
                if page is None or str(page).strip() == "":
                    citation_errors.append(f"{doc_name} [{col}]: missing page/section citation")
                if not quote:
                    citation_errors.append(f"{doc_name} [{col}]: missing verbatim source quote")

    return {
        "document_count": len(results),
        "columns": columns,
        "total_cells": total_cells,
        "not_found_cells": not_found_count,
        "citation_errors_count": len(citation_errors),
        "citation_errors": citation_errors,
        "missing_column_warnings": missing_col_warnings,
        "passed_citation_gate": len(citation_errors) == 0,
    }


def export_csv(payload: Dict[str, Any], columns: List[str], out_path: Path) -> None:
    out_path.parent.mkdir(parents=True, exist_ok=True)
    headers = ["Document"]
    for col in columns:
        headers.extend([col, f"{col} (Page)", f"{col} (Quote)"])
    with out_path.open("w", encoding="utf-8-sig", newline="") as fh:
        writer = csv.writer(fh)
        writer.writerow(headers)
        for doc in payload.get("results") or []:
            ext_map = {str(e.get("column") or "").strip(): e for e in (doc.get("extractions") or [])}
            row = [doc.get("document") or ""]
            for col in columns:
                item = ext_map.get(col, {})
                row.extend(
                    [
                        item.get("value", "Not found"),
                        "" if item.get("page") is None else item.get("page"),
                        item.get("quote", ""),
                    ]
                )
            writer.writerow(row)


def export_xlsx(payload: Dict[str, Any], summary: Dict[str, Any], out_path: Path) -> bool:
    try:
        import openpyxl  # type: ignore
        from openpyxl.comments import Comment  # type: ignore
        from openpyxl.styles import Font, PatternFill  # type: ignore
    except ImportError:
        return False

    wb = openpyxl.Workbook()
    ws = wb.active
    ws.title = "Document Review"

    columns = summary["columns"]
    header_fill = PatternFill("solid", fgColor="1F4E79")
    header_font = Font(bold=True, color="FFFFFF")
    fill_ok = PatternFill("solid", fgColor="E2EFDA")
    fill_warn = PatternFill("solid", fgColor="FFF2CC")
    fill_miss = PatternFill("solid", fgColor="FCE4D6")

    headers = ["Document"] + columns
    ws.append(headers)
    for cell in ws[1]:
        cell.fill = header_fill
        cell.font = header_font

    for row_idx, doc in enumerate(payload.get("results") or [], start=2):
        ws.cell(row=row_idx, column=1, value=doc.get("document") or "")
        doc_path = doc.get("path") or ""
        ext_map = {str(e.get("column") or "").strip(): e for e in (doc.get("extractions") or [])}
        for col_idx, col in enumerate(columns, start=2):
            item = ext_map.get(col, {})
            val = str(item.get("value") or "Not found")
            page = item.get("page")
            quote = str(item.get("quote") or "")
            conf = str(item.get("confidence") or "high").lower()
            cell = ws.cell(row=row_idx, column=col_idx, value=val)

            if val.lower() in {"not found", "unreadable"}:
                cell.fill = fill_miss
            elif conf in {"medium", "low"} or not quote:
                cell.fill = fill_warn
            else:
                cell.fill = fill_ok

            if doc_path and page is not None and str(page).isdigit():
                cell.hyperlink = f"file://{doc_path}#page={page}"
            if quote or page is not None:
                cell.comment = Comment(f"Page {page}: \"{quote}\"", "Tabular Review")

    ws_sum = wb.create_sheet("Summary")
    ws_sum.append(["Metric", "Value"])
    ws_sum.append(["Total Documents", summary["document_count"]])
    ws_sum.append(["Columns Extracted", ", ".join(columns)])
    ws_sum.append(["Total Cells", summary["total_cells"]])
    ws_sum.append(["Not Found Cells", summary["not_found_cells"]])
    ws_sum.append(["Citation Errors", summary["citation_errors_count"]])
    ws_sum.append(["Extraction Date", dt.date.today().isoformat()])

    out_path.parent.mkdir(parents=True, exist_ok=True)
    wb.save(out_path)
    return True


def main() -> int:
    parser = argparse.ArgumentParser(
        description="Validate multi-contract tabular review JSON and export Excel/CSV matrix"
    )
    parser.add_argument("--input", required=True, help="Path to extractions JSON")
    parser.add_argument("--output", required=True, help="Output .xlsx or .csv file path")
    args = parser.parse_args()

    payload = json.loads(Path(args.input).read_text(encoding="utf-8"))
    summary = validate_extractions(payload)

    out_path = Path(args.output)
    exported_as = str(out_path)
    if out_path.suffix.lower() == ".xlsx":
        ok = export_xlsx(payload, summary, out_path)
        if not ok:
            fallback = out_path.with_suffix(".csv")
            export_csv(payload, summary["columns"], fallback)
            exported_as = f"{fallback} (openpyxl not installed; fell back to CSV)"
    else:
        export_csv(payload, summary["columns"], out_path)

    summary["exported_file"] = exported_as
    print(json.dumps(summary, ensure_ascii=False, indent=2))
    return 0 if summary["passed_citation_gate"] else 1


if __name__ == "__main__":
    raise SystemExit(main())
