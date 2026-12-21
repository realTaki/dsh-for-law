#!/usr/bin/env python3
"""Slice long screenshots into overlapping segments and arrange into A4 litigation-evidence PDFs.

Adapted under MIT License from ByronLeeeee/long-image-to-pdf.
Original copyright (c) ByronLeeeee.

Enhancements for dsh-for-law:
- Dual rendering engine: ReportLab (preferred) with automatic Pillow native A4 grid PDF fallback.
- Single-file (--source) and batch-directory (--source-dir) processing.
- Source SHA-256 hashing for electronic evidence preservation + %PDF- header verification.
- Structured JSON manifest output (--manifest) for downstream evidence index generation.
"""

from __future__ import annotations

import argparse
import hashlib
import json
import sys
from pathlib import Path
from typing import Any

from PIL import Image as PILImage, ImageDraw, ImageFile

ImageFile.LOAD_TRUNCATED_IMAGES = True

SUPPORTED_EXTS = {".png", ".jpg", ".jpeg", ".webp", ".bmp", ".tif", ".tiff"}


def sha256_file(path: Path) -> str:
    h = hashlib.sha256()
    with path.open("rb") as fh:
        for chunk in iter(lambda: fh.read(65536), b""):
            h.update(chunk)
    return h.hexdigest()


def verify_pdf_header(pdf_path: Path) -> bool:
    if not pdf_path.is_file() or pdf_path.stat().st_size < 64:
        return False
    with pdf_path.open("rb") as fh:
        return fh.read(5) == b"%PDF-"


def slice_image(
    source_path: Path,
    output_dir: Path,
    slice_height: int,
    overlap: int,
    prefix: str,
) -> tuple[list[Path], tuple[int, int]]:
    if slice_height <= overlap:
        raise ValueError("slice_height must be greater than overlap.")

    img = PILImage.open(source_path)
    img_width, img_height = img.size
    img_format = img.format or "PNG"

    output_suffix = source_path.suffix.lower() if source_path.suffix else ".png"
    save_format = "PNG" if output_suffix not in {".jpg", ".jpeg", ".png", ".webp"} else img_format
    save_suffix = ".png" if save_format == "PNG" else output_suffix

    slices: list[Path] = []
    start_y = 0
    slice_index = 0
    effective_step = max(1, slice_height - overlap)

    while start_y < img_height:
        end_y = min(start_y + slice_height, img_height)
        current_height = end_y - start_y
        if start_y > 0 and current_height < (overlap * 0.5):
            break

        crop = img.crop((0, start_y, img_width, end_y))
        if save_format == "JPEG" and crop.mode in ("RGBA", "P"):
            crop = crop.convert("RGB")
        slice_path = output_dir / f"{prefix}_slice_{slice_index:04d}{save_suffix}"
        crop.save(slice_path, format=save_format)
        crop.close()
        slices.append(slice_path)

        slice_index += 1
        start_y += effective_step

    img.close()
    return slices, (img_width, img_height)


def build_pdf_reportlab(
    slice_paths: list[Path],
    pdf_path: Path,
    cols: int,
    rows: int,
    layout: str,
) -> int:
    from reportlab.lib import colors as reportlab_colors
    from reportlab.lib.pagesizes import A4
    from reportlab.lib.units import mm
    from reportlab.platypus import (
        Image as ReportLabImage,
        PageBreak,
        SimpleDocTemplate,
        Spacer,
        Table,
        TableStyle,
    )

    doc = SimpleDocTemplate(
        str(pdf_path),
        pagesize=A4,
        topMargin=10 * mm,
        bottomMargin=10 * mm,
        leftMargin=10 * mm,
        rightMargin=10 * mm,
    )
    content_width, content_height = doc.width, doc.height
    adjusted_height = content_height * 0.98
    cell_padding = 1.0 * mm

    cell_w = content_width / cols
    cell_h = adjusted_height / rows
    box_w = max(1 * mm, cell_w - 2 * cell_padding)
    box_h = max(1 * mm, cell_h - 2 * cell_padding)

    per_page = cols * rows
    num_pages = (len(slice_paths) + per_page - 1) // per_page

    style = TableStyle(
        [
            ("GRID", (0, 0), (-1, -1), 0.25, reportlab_colors.lightgrey),
            ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
            ("ALIGN", (0, 0), (-1, -1), "CENTER"),
            ("LEFTPADDING", (0, 0), (-1, -1), cell_padding),
            ("RIGHTPADDING", (0, 0), (-1, -1), cell_padding),
            ("TOPPADDING", (0, 0), (-1, -1), cell_padding),
            ("BOTTOMPADDING", (0, 0), (-1, -1), cell_padding),
        ]
    )

    def make_rl_img(p: Path) -> Any:
        with PILImage.open(p) as im:
            ow, oh = im.size
            ratio = min(box_w / ow, box_h / oh)
            return ReportLabImage(str(p), width=ow * ratio, height=oh * ratio)

    story: list[Any] = []
    for page_num in range(num_pages):
        chunk = slice_paths[page_num * per_page : (page_num + 1) * per_page]
        grid: list[list[Any]] = [[Spacer(1, 1) for _ in range(cols)] for _ in range(rows)]
        idx = 0
        if layout == "column":
            for c in range(cols):
                for r in range(rows):
                    if idx < len(chunk):
                        grid[r][c] = make_rl_img(chunk[idx])
                        idx += 1
        else:
            for r in range(rows):
                for c in range(cols):
                    if idx < len(chunk):
                        grid[r][c] = make_rl_img(chunk[idx])
                        idx += 1

        tbl = Table(grid, colWidths=[cell_w] * cols, rowHeights=[cell_h] * rows)
        tbl.setStyle(style)
        story.append(tbl)
        if page_num < num_pages - 1:
            story.append(PageBreak())

    doc.build(story)
    return num_pages


def build_pdf_pillow(
    slice_paths: list[Path],
    pdf_path: Path,
    cols: int,
    rows: int,
    layout: str,
    dpi: int = 150,
) -> int:
    # A4 at given DPI: 8.27 x 11.69 inches
    page_w = int(round(8.27 * dpi))
    page_h = int(round(11.69 * dpi))
    margin = int(round(0.4 * dpi))  # ~10mm
    pad = max(4, int(round(0.05 * dpi)))

    content_w = page_w - 2 * margin
    content_h = page_h - 2 * margin
    cell_w = content_w // cols
    cell_h = content_h // rows
    box_w = max(10, cell_w - 2 * pad)
    box_h = max(10, cell_h - 2 * pad)

    per_page = cols * rows
    num_pages = (len(slice_paths) + per_page - 1) // per_page
    pages: list[PILImage.Image] = []

    for page_num in range(num_pages):
        chunk = slice_paths[page_num * per_page : (page_num + 1) * per_page]
        canvas = PILImage.new("RGB", (page_w, page_h), (255, 255, 255))
        draw = ImageDraw.Draw(canvas)

        # Draw light grid borders matching court-evidence layout
        for r in range(rows):
            for c in range(cols):
                x0 = margin + c * cell_w
                y0 = margin + r * cell_h
                draw.rectangle([x0, y0, x0 + cell_w, y0 + cell_h], outline=(211, 211, 211), width=1)

        order: list[tuple[int, int]] = []
        if layout == "column":
            for c in range(cols):
                for r in range(rows):
                    order.append((r, c))
        else:
            for r in range(rows):
                for c in range(cols):
                    order.append((r, c))

        for idx, p in enumerate(chunk):
            r, c = order[idx]
            with PILImage.open(p) as raw:
                im = raw.convert("RGB")
                ow, oh = im.size
                ratio = min(box_w / ow, box_h / oh)
                nw = max(1, int(round(ow * ratio)))
                nh = max(1, int(round(oh * ratio)))
                resized = im.resize((nw, nh), PILImage.LANCZOS)
                x0 = margin + c * cell_w + (cell_w - nw) // 2
                y0 = margin + r * cell_h + (cell_h - nh) // 2
                canvas.paste(resized, (x0, y0))

        pages.append(canvas)

    first, rest = pages[0], pages[1:]
    first.save(str(pdf_path), "PDF", resolution=float(dpi), save_all=True, append_images=rest)
    for pg in pages:
        pg.close()
    return num_pages


def process_one(
    source_path: Path,
    out_dir: Path,
    pdf_name: str,
    slice_height: int,
    overlap: int,
    cols: int,
    rows: int,
    layout: str,
    cleanup: bool,
    engine_pref: str,
) -> dict[str, Any]:
    out_dir.mkdir(parents=True, exist_ok=True)
    src_hash = sha256_file(source_path)
    slices, (w, h) = slice_image(source_path, out_dir, slice_height, overlap, prefix=source_path.stem)
    if not slices:
        raise RuntimeError(f"No slices generated for {source_path}")

    pdf_path = out_dir / pdf_name
    engine_used = "reportlab"
    if engine_pref == "pillow":
        engine_used = "pillow"
        num_pages = build_pdf_pillow(slices, pdf_path, cols, rows, layout)
    else:
        try:
            num_pages = build_pdf_reportlab(slices, pdf_path, cols, rows, layout)
        except ImportError:
            engine_used = "pillow"
            num_pages = build_pdf_pillow(slices, pdf_path, cols, rows, layout)

    deleted = 0
    if cleanup:
        for sp in slices:
            sp.unlink(missing_ok=True)
            deleted += 1

    pdf_valid = verify_pdf_header(pdf_path)
    return {
        "source_file": str(source_path.resolve()),
        "source_sha256": src_hash,
        "dimensions_px": {"width": w, "height": h},
        "total_slices": len(slices),
        "pdf_pages": num_pages,
        "engine_used": engine_used,
        "cleanup_deleted_slices": deleted,
        "final_pdf_path": str(pdf_path.resolve()),
        "pdf_valid": pdf_valid,
    }


def main() -> int:
    parser = argparse.ArgumentParser(description="Slice long evidence screenshots into paginated A4 PDFs.")
    src_group = parser.add_mutually_exclusive_group(required=True)
    src_group.add_argument("--source", help="Path to a single long screenshot image.")
    src_group.add_argument("--source-dir", help="Directory containing multiple long screenshots for batch processing.")
    parser.add_argument("--out-dir", required=True, help="Output directory for generated PDF(s).")
    parser.add_argument("--pdf-name", default="output.pdf", help="Output PDF filename (single-file mode).")
    parser.add_argument("--slice-height", type=int, default=2000, help="Slice height in pixels (default: 2000).")
    parser.add_argument("--overlap", type=int, default=200, help="Overlap height in pixels (default: 200).")
    parser.add_argument("--cols", type=int, default=2, help="Images per row (default: 2).")
    parser.add_argument("--rows", type=int, default=2, help="Images per column (default: 2).")
    parser.add_argument("--layout", choices=["grid", "column"], default="grid", help="Cell order (default: grid).")
    parser.add_argument("--cleanup", action="store_true", help="Delete intermediate slice images after PDF creation.")
    parser.add_argument("--engine", choices=["auto", "reportlab", "pillow"], default="auto")
    parser.add_argument("--manifest", help="Optional JSON output path for SHA-256 & pagination manifest.")
    args = parser.parse_args()

    out_dir = Path(args.out_dir).expanduser().resolve()
    results: list[dict[str, Any]] = []

    if args.source:
        src = Path(args.source).expanduser().resolve()
        if not src.is_file():
            print(f"ERROR: Source image not found -> {src}", file=sys.stderr)
            return 2
        res = process_one(
            src, out_dir, args.pdf_name, args.slice_height, args.overlap,
            args.cols, args.rows, args.layout, args.cleanup, args.engine,
        )
        results.append(res)
    else:
        src_dir = Path(args.source_dir).expanduser().resolve()
        if not src_dir.is_dir():
            print(f"ERROR: Source directory not found -> {src_dir}", file=sys.stderr)
            return 2
        images = sorted(
            p for p in src_dir.iterdir()
            if p.is_file() and not p.name.startswith(".") and p.suffix.lower() in SUPPORTED_EXTS
        )
        if not images:
            print(f"ERROR: No supported images found in {src_dir}", file=sys.stderr)
            return 2
        for img_path in images:
            res = process_one(
                img_path, out_dir, f"{img_path.stem}.pdf", args.slice_height, args.overlap,
                args.cols, args.rows, args.layout, args.cleanup, args.engine,
            )
            results.append(res)

    summary = {
        "status": "Success" if all(r["pdf_valid"] for r in results) else "Failed",
        "processed_count": len(results),
        "total_pdf_pages": sum(r["pdf_pages"] for r in results),
        "items": results,
    }
    if args.manifest:
        m_path = Path(args.manifest).expanduser().resolve()
        m_path.parent.mkdir(parents=True, exist_ok=True)
        m_path.write_text(json.dumps(summary, ensure_ascii=False, indent=2), encoding="utf-8")

    print("--- TASK COMPLETION SUMMARY ---")
    print(f"STATUS: {summary['status']}")
    print(f"PROCESSED_COUNT: {summary['processed_count']}")
    print(f"TOTAL_PDF_PAGES: {summary['total_pdf_pages']}")
    for r in results:
        print(f"FINAL_PDF_PATH: {r['final_pdf_path']} (pages={r['pdf_pages']}, slices={r['total_slices']}, engine={r['engine_used']}, valid={r['pdf_valid']}, sha256={r['source_sha256'][:16]}...)")
    print("-------------------------------")
    return 0 if summary["status"] == "Success" else 1


if __name__ == "__main__":
    sys.exit(main())
