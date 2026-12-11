#!/usr/bin/env python3
"""Zero-dependency Chinese legal Markdown-to-DOCX converter & DOCX template filler.

Uses only Python standard library (zipfile + xml.etree.ElementTree) so it runs
out of the box on macOS, Windows, and Linux without pip-installing python-docx.

Subcommands:
  md2docx    Convert a Markdown file to a Chinese legal styled .docx
  fill       Fill {{placeholder}} tokens in a .docx template from a JSON file
  check      Verify a .docx file is valid OOXML and report any leftover {{...}}
  batch-sync Generate paired .docx templates alongside .md templates
"""

from __future__ import annotations

import argparse
import json
import re
import sys
import zipfile
from pathlib import Path
from xml.etree import ElementTree as ET
from xml.sax.saxutils import escape

W_NS = "http://schemas.openxmlformats.org/wordprocessingml/2006/main"
R_NS = "http://schemas.openxmlformats.org/officeDocument/2006/relationships"
XML_NS = "http://www.w3.org/XML/1998/namespace"

ET.register_namespace("w", W_NS)
ET.register_namespace("r", R_NS)

# Page & typography presets (lengths in twips: 1 mm = 56.6929 twips; font size in half-points)
PRESETS: dict[str, dict] = {
    "court-filing": {
        "desc": "中国诉讼/仲裁文书（近国标公文：黑体二号居中标题、仿宋三号、28磅固定行距、首行缩进2字符）",
        "margin_top": 2098,     # 37mm
        "margin_bottom": 1984,  # 35mm
        "margin_left": 1587,    # 28mm
        "margin_right": 1474,   # 26mm
        "body_font": "仿宋_GB2312",
        "body_ascii": "Times New Roman",
        "body_sz": 32,          # 三号 (16pt)
        "line_spacing": 560,    # 28pt exact
        "line_rule": "exact",
        "first_line_indent": 640,  # 2 chars at 16pt
        "h1_font": "黑体",
        "h1_sz": 44,            # 二号 (22pt)
        "h1_align": "center",
        "h1_color": "000000",
        "h2_font": "黑体",
        "h2_sz": 32,            # 三号 (16pt)
        "h2_color": "000000",
        "h3_font": "楷体_GB2312",
        "h3_sz": 32,
        "h3_color": "000000",
        "th_fill": "F2F2F2",
        "th_color": "000000",
        "table_sz": 24,         # 小四 (12pt)
    },
    "legal-opinion": {
        "desc": "正式法律意见书/尽调/合规/研究报告（黑体分级标题、宋体小四、1.5倍行距、深色表头）",
        "margin_top": 1440,     # 25.4mm
        "margin_bottom": 1440,
        "margin_left": 1587,    # 28mm
        "margin_right": 1587,
        "body_font": "宋体",
        "body_ascii": "Times New Roman",
        "body_sz": 24,          # 小四 (12pt)
        "line_spacing": 360,    # 1.5x (240 = single)
        "line_rule": "auto",
        "first_line_indent": 480,  # 2 chars at 12pt
        "h1_font": "黑体",
        "h1_sz": 36,            # 小二 (18pt)
        "h1_align": "center",
        "h1_color": "1B2432",
        "h2_font": "黑体",
        "h2_sz": 28,            # 四号 (14pt)
        "h2_color": "1B2432",
        "h3_font": "黑体",
        "h3_sz": 24,            # 小四加粗
        "h3_color": "1B2432",
        "th_fill": "1B2432",
        "th_color": "FFFFFF",
        "table_sz": 21,         # 五号 (10.5pt)
    },
    "contract": {
        "desc": "合同协议文本（宋体四号/小四、1.35倍行距、清晰条款层级与表格签章区）",
        "margin_top": 1440,
        "margin_bottom": 1440,
        "margin_left": 1440,
        "margin_right": 1440,
        "body_font": "宋体",
        "body_ascii": "Times New Roman",
        "body_sz": 24,          # 小四 (12pt)
        "line_spacing": 324,    # 1.35x
        "line_rule": "auto",
        "first_line_indent": 480,
        "h1_font": "黑体",
        "h1_sz": 36,
        "h1_align": "center",
        "h1_color": "000000",
        "h2_font": "黑体",
        "h2_sz": 26,
        "h2_color": "000000",
        "h3_font": "黑体",
        "h3_sz": 24,
        "h3_color": "000000",
        "th_fill": "EBECEE",
        "th_color": "000000",
        "table_sz": 21,
    },
    "memo": {
        "desc": "法务备忘录/合规清单/纪要（微软雅黑/宋体紧凑现代排版、浅灰表头）",
        "margin_top": 1247,     # 22mm
        "margin_bottom": 1247,
        "margin_left": 1361,    # 24mm
        "margin_right": 1361,
        "body_font": "微软雅黑",
        "body_ascii": "Calibri",
        "body_sz": 21,          # 五号 (10.5pt)
        "line_spacing": 312,    # 1.3x
        "line_rule": "auto",
        "first_line_indent": 0,
        "h1_font": "微软雅黑",
        "h1_sz": 32,
        "h1_align": "left",
        "h1_color": "171717",
        "h2_font": "微软雅黑",
        "h2_sz": 26,
        "h2_color": "171717",
        "h3_font": "微软雅黑",
        "h3_sz": 22,
        "h3_color": "374151",
        "th_fill": "1F2937",
        "th_color": "FFFFFF",
        "table_sz": 19,
    },
}


def _strip_frontmatter(text: str) -> str:
    if text.startswith("---\n") or text.startswith("---\r\n"):
        parts = re.split(r"\r?\n---\r?\n", text, maxsplit=1)
        if len(parts) == 2:
            return parts[1]
    return text


def _inline_runs_xml(
    text: str,
    font_ea: str,
    font_ascii: str,
    sz: int,
    color: str | None = None,
    force_bold: bool = False,
) -> str:
    """Parse lightweight Markdown inline formatting (**bold**, *italic*, `code`, [label](url))."""
    # Convert markdown links [text](url) -> text (url) if url differs from text
    text = re.sub(r"\[([^\]]+)\]\((https?://[^)]+)\)", r"\1（\2）", text)
    tokens = re.split(r"(\*\*[^*]+\*\*|`[^`]+`|\*[^*]+\*)", text)
    out: list[str] = []
    for tok in tokens:
        if not tok:
            continue
        bold = force_bold
        italic = False
        code = False
        val = tok
        if tok.startswith("**") and tok.endswith("**") and len(tok) > 4:
            bold = True
            val = tok[2:-2]
        elif tok.startswith("`") and tok.endswith("`") and len(tok) > 2:
            code = True
            val = tok[1:-1]
        elif tok.startswith("*") and tok.endswith("*") and len(tok) > 2:
            italic = True
            val = tok[1:-1]

        r_ascii = "Consolas" if code else font_ascii
        rpr = [
            f'<w:rFonts w:ascii="{escape(r_ascii)}" w:hAnsi="{escape(r_ascii)}" '
            f'w:eastAsia="{escape(font_ea)}" w:cs="{escape(r_ascii)}"/>',
            f'<w:sz w:val="{sz}"/><w:szCs w:val="{sz}"/>',
        ]
        if bold:
            rpr.append("<w:b/><w:bCs/>")
        if italic:
            rpr.append("<w:i/><w:iCs/>")
        if color:
            rpr.append(f'<w:color w:val="{color}"/>')
        if code:
            rpr.append('<w:shd w:val="clear" w:color="auto" w:fill="F3F4F6"/>')

        out.append(
            f'<w:r><w:rPr>{"".join(rpr)}</w:rPr>'
            f'<w:t xml:space="preserve">{escape(val)}</w:t></w:r>'
        )
    return "".join(out)


def _para_xml(
    text: str,
    preset: dict,
    *,
    align: str | None = None,
    indent: int | None = None,
    left_indent: int = 0,
    space_before: int = 0,
    space_after: int = 80,
    font_ea: str | None = None,
    sz: int | None = None,
    color: str | None = None,
    bold: bool = False,
    shade_fill: str | None = None,
    left_border: str | None = None,
    bottom_border: str | None = None,
    keep_next: bool = False,
) -> str:
    ppr = [
        f'<w:spacing w:before="{space_before}" w:after="{space_after}" '
        f'w:line="{preset["line_spacing"]}" w:lineRule="{preset["line_rule"]}"/>'
    ]
    if align:
        ppr.append(f'<w:jc w:val="{align}"/>')
    ind_attrs = []
    if left_indent:
        ind_attrs.append(f'w:left="{left_indent}"')
    if indent:
        ind_attrs.append(f'w:firstLine="{indent}"')
    if ind_attrs:
        ppr.append(f'<w:ind {" ".join(ind_attrs)}/>')
    if keep_next:
        ppr.append("<w:keepNext/>")
    if shade_fill:
        ppr.append(f'<w:shd w:val="clear" w:color="auto" w:fill="{shade_fill}"/>')
    if left_border or bottom_border:
        b = []
        if left_border:
            b.append(f'<w:left w:val="single" w:sz="18" w:space="8" w:color="{left_border}"/>')
        if bottom_border:
            b.append(f'<w:bottom w:val="single" w:sz="6" w:space="4" w:color="{bottom_border}"/>')
        ppr.append(f'<w:pBdr>{"".join(b)}</w:pBdr>')

    runs = _inline_runs_xml(
        text,
        font_ea or preset["body_font"],
        preset["body_ascii"],
        sz or preset["body_sz"],
        color=color,
        force_bold=bold,
    )
    return f'<w:p><w:pPr>{"".join(ppr)}</w:pPr>{runs}</w:p>'


def _table_xml(rows: list[list[str]], preset: dict) -> str:
    if not rows:
        return ""
    ncols = max(len(r) for r in rows)
    total_w = 9000  # ~159mm usable A4 width
    col_w = max(900, total_w // max(1, ncols))
    grid = "".join(f'<w:gridCol w:w="{col_w}"/>' for _ in range(ncols))

    tbl_pr = (
        "<w:tblPr>"
        '<w:tblW w:w="5000" w:type="pct"/>'
        "<w:tblBorders>"
        '<w:top w:val="single" w:sz="6" w:space="0" w:color="BDBDBD"/>'
        '<w:left w:val="single" w:sz="6" w:space="0" w:color="BDBDBD"/>'
        '<w:bottom w:val="single" w:sz="6" w:space="0" w:color="BDBDBD"/>'
        '<w:right w:val="single" w:sz="6" w:space="0" w:color="BDBDBD"/>'
        '<w:insideH w:val="single" w:sz="4" w:space="0" w:color="D1D5DB"/>'
        '<w:insideV w:val="single" w:sz="4" w:space="0" w:color="D1D5DB"/>'
        "</w:tblBorders>"
        "<w:tblCellMar>"
        '<w:top w:w="80" w:type="dxa"/><w:bottom w:w="80" w:type="dxa"/>'
        '<w:left w:w="110" w:type="dxa"/><w:right w:w="110" w:type="dxa"/>'
        "</w:tblCellMar>"
        "</w:tblPr>"
    )

    tr_xmls: list[str] = []
    for r_idx, row in enumerate(rows):
        is_hdr = r_idx == 0
        padded = row + [""] * (ncols - len(row))
        tcs: list[str] = []
        for cell in padded:
            shd = f'<w:shd w:val="clear" w:color="auto" w:fill="{preset["th_fill"]}"/>' if is_hdr else ""
            tc_pr = f'<w:tcPr><w:tcW w:w="{col_w}" w:type="dxa"/>{shd}<w:vAlign w:val="center"/></w:tcPr>'
            cell_p = _para_xml(
                cell.strip(),
                preset,
                indent=0,
                space_before=20,
                space_after=20,
                sz=preset["table_sz"],
                color=preset["th_color"] if is_hdr else "171717",
                bold=is_hdr,
            )
            tcs.append(f"<w:tc>{tc_pr}{cell_p}</w:tc>")
        tr_pr = "<w:trPr><w:tblHeader/><w:cantSplit/></w:trPr>" if is_hdr else "<w:trPr><w:cantSplit/></w:trPr>"
        tr_xmls.append(f"<w:tr>{tr_pr}{''.join(tcs)}</w:tr>")

    return f"<w:tbl>{tbl_pr}<w:tblGrid>{grid}</w:tblGrid>{''.join(tr_xmls)}</w:tbl>"


def _is_table_sep(line: str) -> bool:
    s = line.strip()
    if "|" not in s:
        return False
    cells = [c.strip() for c in s.strip("|").split("|")]
    return bool(cells) and all(re.fullmatch(r":?-{2,}:?", c) for c in cells)


def _split_table_row(line: str) -> list[str]:
    return [c.strip() for c in line.strip().strip("|").split("|")]


def markdown_to_body_xml(md_text: str, preset: dict) -> str:
    lines = _strip_frontmatter(md_text).splitlines()
    blocks: list[str] = []
    i = 0
    n = len(lines)

    while i < n:
        raw = lines[i]
        stripped = raw.strip()

        if not stripped:
            i += 1
            continue

        # Code fence -> shaded monospace block
        if stripped.startswith("```"):
            code_lines: list[str] = []
            i += 1
            while i < n and not lines[i].strip().startswith("```"):
                code_lines.append(lines[i])
                i += 1
            i += 1  # skip closing ```
            for cl in code_lines:
                blocks.append(
                    _para_xml(
                        cl if cl else " ",
                        preset,
                        indent=0,
                        left_indent=240,
                        space_before=0,
                        space_after=20,
                        font_ea="宋体",
                        sz=20,
                        shade_fill="F3F4F6",
                    )
                )
            continue

        # Horizontal rule
        if re.fullmatch(r"[-*_]{3,}", stripped):
            blocks.append(
                _para_xml("", preset, indent=0, space_before=60, space_after=120, bottom_border="D1D5DB")
            )
            i += 1
            continue

        # Headings
        hm = re.match(r"^(#{1,4})\s+(.*)$", stripped)
        if hm:
            lvl = len(hm.group(1))
            title = hm.group(2).strip()
            if lvl == 1:
                blocks.append(
                    _para_xml(
                        title,
                        preset,
                        align=preset["h1_align"],
                        indent=0,
                        space_before=120,
                        space_after=240,
                        font_ea=preset["h1_font"],
                        sz=preset["h1_sz"],
                        color=preset["h1_color"],
                        bold=True,
                        keep_next=True,
                    )
                )
            elif lvl == 2:
                blocks.append(
                    _para_xml(
                        title,
                        preset,
                        indent=0,
                        space_before=200,
                        space_after=100,
                        font_ea=preset["h2_font"],
                        sz=preset["h2_sz"],
                        color=preset["h2_color"],
                        bold=True,
                        keep_next=True,
                    )
                )
            else:
                blocks.append(
                    _para_xml(
                        title,
                        preset,
                        indent=0,
                        space_before=140,
                        space_after=80,
                        font_ea=preset["h3_font"],
                        sz=preset["h3_sz"],
                        color=preset["h3_color"],
                        bold=True,
                        keep_next=True,
                    )
                )
            i += 1
            continue

        # Markdown table
        if "|" in stripped and i + 1 < n and _is_table_sep(lines[i + 1]):
            rows = [_split_table_row(lines[i])]
            i += 2
            while i < n and "|" in lines[i] and lines[i].strip():
                rows.append(_split_table_row(lines[i]))
                i += 1
            blocks.append(_table_xml(rows, preset))
            blocks.append(_para_xml("", preset, indent=0, space_before=0, space_after=80))
            continue

        # Blockquote
        if stripped.startswith(">"):
            q_lines: list[str] = []
            while i < n and lines[i].strip().startswith(">"):
                q_lines.append(re.sub(r"^>\s?", "", lines[i].strip()))
                i += 1
            blocks.append(
                _para_xml(
                    " ".join(q_lines),
                    preset,
                    indent=0,
                    left_indent=240,
                    space_before=80,
                    space_after=100,
                    sz=max(20, preset["body_sz"] - 2),
                    color="374151",
                    shade_fill="F9FAFB",
                    left_border="D96B00",
                )
            )
            continue

        # Bullet / numbered list item
        lm = re.match(r"^(\s*)([-*+]|\d+\.)\s+(.*)$", raw)
        if lm:
            depth = len(lm.group(1)) // 2
            marker = "• " if lm.group(2) in ("-", "*", "+") else f"{lm.group(2)} "
            blocks.append(
                _para_xml(
                    marker + lm.group(3).strip(),
                    preset,
                    indent=0,
                    left_indent=360 + depth * 280,
                    space_before=20,
                    space_after=60,
                )
            )
            i += 1
            continue

        # Signature / closing right-aligned lines for court-filing
        is_sig = (
            preset is PRESETS["court-filing"]
            and re.match(r"^(此致|具状人|申请人|答辩人|上诉人|委托诉讼代理人|律师事务所|日期|20\d\d年|____年)", stripped)
        )
        blocks.append(
            _para_xml(
                stripped,
                preset,
                align="right" if is_sig and not stripped.startswith("此致") else None,
                indent=0 if is_sig else preset["first_line_indent"],
                space_before=40 if is_sig else 0,
                space_after=80,
            )
        )
        i += 1

    return "".join(blocks)


def build_docx_bytes(md_text: str, preset_name: str = "legal-opinion") -> bytes:
    if preset_name not in PRESETS:
        raise ValueError(f"Unknown preset '{preset_name}'. Choose from: {', '.join(PRESETS)}")
    preset = PRESETS[preset_name]
    body_xml = markdown_to_body_xml(md_text, preset)

    sect_pr = (
        "<w:sectPr>"
        '<w:footerReference w:type="default" r:id="rId1"/>'
        '<w:pgSz w:w="11906" w:h="16838"/>'
        f'<w:pgMar w:top="{preset["margin_top"]}" w:right="{preset["margin_right"]}" '
        f'w:bottom="{preset["margin_bottom"]}" w:left="{preset["margin_left"]}" '
        'w:header="720" w:footer="720" w:gutter="0"/>'
        "</w:sectPr>"
    )

    document_xml = (
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
        f'<w:document xmlns:w="{W_NS}" xmlns:r="{R_NS}">'
        f"<w:body>{body_xml}{sect_pr}</w:body>"
        "</w:document>"
    )

    footer_xml = (
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
        f'<w:ftr xmlns:w="{W_NS}">'
        '<w:p><w:pPr><w:jc w:val="center"/></w:pPr>'
        '<w:r><w:rPr><w:sz w:val="18"/><w:color w:val="6B7280"/></w:rPr>'
        '<w:t xml:space="preserve">第 </w:t></w:r>'
        '<w:fldSimple w:instr=" PAGE "><w:r><w:rPr><w:sz w:val="18"/><w:color w:val="6B7280"/></w:rPr>'
        '<w:t>1</w:t></w:r></w:fldSimple>'
        '<w:r><w:rPr><w:sz w:val="18"/><w:color w:val="6B7280"/></w:rPr>'
        '<w:t xml:space="preserve"> 页</w:t></w:r>'
        "</w:p></w:ftr>"
    )

    content_types = (
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
        '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">'
        '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>'
        '<Default Extension="xml" ContentType="application/xml"/>'
        '<Override PartName="/word/document.xml" '
        'ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>'
        '<Override PartName="/word/footer1.xml" '
        'ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.footer+xml"/>'
        "</Types>"
    )

    root_rels = (
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
        '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
        '<Relationship Id="rId1" '
        'Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" '
        'Target="word/document.xml"/>'
        "</Relationships>"
    )

    doc_rels = (
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
        '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
        '<Relationship Id="rId1" '
        'Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/footer" '
        'Target="footer1.xml"/>'
        "</Relationships>"
    )

    from io import BytesIO

    buf = BytesIO()
    with zipfile.ZipFile(buf, "w", compression=zipfile.ZIP_DEFLATED) as zf:
        zf.writestr("[Content_Types].xml", content_types)
        zf.writestr("_rels/.rels", root_rels)
        zf.writestr("word/document.xml", document_xml)
        zf.writestr("word/_rels/document.xml.rels", doc_rels)
        zf.writestr("word/footer1.xml", footer_xml)
    return buf.getvalue()


def _replace_in_xml_part(xml_bytes: bytes, mapping: dict[str, str]) -> tuple[bytes, int]:
    """Replace {{key}} placeholders even when Word splits them across multiple <w:r> runs."""
    root = ET.fromstring(xml_bytes)
    t_tag = f"{{{W_NS}}}t"
    p_tag = f"{{{W_NS}}}p"
    replaced = 0

    for p in root.iter(p_tag):
        t_nodes = list(p.iter(t_tag))
        if not t_nodes:
            continue
        full_text = "".join(n.text or "" for n in t_nodes)
        if "{{" not in full_text:
            continue
        new_text = full_text
        for k, v in mapping.items():
            token = f"{{{{{k}}}}}"
            if token in new_text:
                cnt = new_text.count(token)
                new_text = new_text.replace(token, str(v))
                replaced += cnt
        if new_text != full_text:
            t_nodes[0].text = new_text
            t_nodes[0].set(f"{{{XML_NS}}}space", "preserve")
            for extra in t_nodes[1:]:
                extra.text = ""

    return ET.tostring(root, encoding="utf-8", xml_declaration=True), replaced


def fill_docx_template(template_path: Path, data: dict[str, str], output_path: Path) -> tuple[int, list[str]]:
    total_replaced = 0
    leftovers: list[str] = []
    with zipfile.ZipFile(template_path, "r") as zin, zipfile.ZipFile(
        output_path, "w", compression=zipfile.ZIP_DEFLATED
    ) as zout:
        for item in zin.infolist():
            raw = zin.read(item.filename)
            if item.filename.startswith("word/") and item.filename.endswith(".xml"):
                raw, cnt = _replace_in_xml_part(raw, data)
                total_replaced += cnt
                text = raw.decode("utf-8", errors="replace")
                leftovers.extend(re.findall(r"\{\{[^}]+\}\}", text))
            zout.writestr(item, raw)
    return total_replaced, sorted(set(leftovers))


def check_docx(path: Path) -> tuple[bool, list[str]]:
    issues: list[str] = []
    if not path.is_file():
        return False, [f"File not found: {path}"]
    try:
        with zipfile.ZipFile(path, "r") as zf:
            names = set(zf.namelist())
            for req in ("[Content_Types].xml", "_rels/.rels", "word/document.xml"):
                if req not in names:
                    issues.append(f"Missing required OOXML part: {req}")
            if "word/document.xml" in names:
                raw = zf.read("word/document.xml")
                ET.fromstring(raw)  # verify well-formed XML
                leftovers = sorted(set(re.findall(r"\{\{[^}]+\}\}", raw.decode("utf-8", errors="replace"))))
                if leftovers:
                    issues.append(f"Unfilled placeholders ({len(leftovers)}): {', '.join(leftovers[:8])}")
    except Exception as exc:
        issues.append(f"Invalid DOCX archive/XML: {exc}")
    return len(issues) == 0, issues


def infer_preset(md_path: Path) -> str:
    s = md_path.as_posix().lower()
    if "/contracts/" in s or "contract" in s or "nda" in s:
        return "contract"
    if any(k in s for k in ("/civil-", "/criminal-", "/administrative/", "/arbitration/", "/enforcement/", "/preservation/", "/structured/", "lawyer-letter")):
        return "court-filing"
    if any(k in s for k in ("opinion", "report", "pia", "consultation")):
        return "legal-opinion"
    return "memo"


def main() -> int:
    parser = argparse.ArgumentParser(description="Zero-dependency Chinese legal DOCX converter & filler")
    sub = parser.add_subparsers(dest="cmd", required=True)

    p_md = sub.add_parser("md2docx", help="Convert Markdown to Chinese legal DOCX")
    p_md.add_argument("input", type=Path)
    p_md.add_argument("output", type=Path)
    p_md.add_argument("--preset", choices=list(PRESETS.keys()), default=None)

    p_fill = sub.add_parser("fill", help="Fill {{placeholders}} in a DOCX template from JSON")
    p_fill.add_argument("template", type=Path)
    p_fill.add_argument("json_data", type=Path)
    p_fill.add_argument("output", type=Path)
    p_fill.add_argument("--strict", action="store_true", help="Fail if any {{placeholder}} remains")

    p_chk = sub.add_parser("check", help="Validate DOCX OOXML integrity and leftover placeholders")
    p_chk.add_argument("target", type=Path)

    p_sync = sub.add_parser("batch-sync", help="Generate paired .docx templates next to .md templates")
    p_sync.add_argument("root", type=Path)
    p_sync.add_argument("--overwrite", action="store_true")

    args = parser.parse_args()

    if args.cmd == "md2docx":
        preset = args.preset or infer_preset(args.input)
        md_text = args.input.read_text(encoding="utf-8")
        args.output.parent.mkdir(parents=True, exist_ok=True)
        args.output.write_bytes(build_docx_bytes(md_text, preset))
        print(f"OK: wrote {args.output} (preset={preset})")
        return 0

    if args.cmd == "fill":
        data = json.loads(args.json_data.read_text(encoding="utf-8"))
        args.output.parent.mkdir(parents=True, exist_ok=True)
        cnt, leftovers = fill_docx_template(args.template, data, args.output)
        print(f"OK: filled {cnt} placeholder(s) -> {args.output}")
        if leftovers:
            print(f"WARN: leftover placeholders: {', '.join(leftovers)}")
            if args.strict:
                return 1
        return 0

    if args.cmd == "check":
        ok, issues = check_docx(args.target)
        if ok:
            print(f"PASS: {args.target} is valid OOXML with zero unfilled placeholders.")
            return 0
        print(f"FAIL: {args.target}")
        for iss in issues:
            print(f"  - {iss}")
        return 1

    if args.cmd == "batch-sync":
        md_files = sorted(
            p for p in args.root.rglob("*.md")
            if p.name == "TEMPLATE.md" or ("templates" in p.parts and p.name != "README.md")
        )
        created = skipped = 0
        for md in md_files:
            out = md.with_suffix(".docx")
            if out.exists() and not args.overwrite:
                skipped += 1
                continue
            preset = infer_preset(md)
            out.write_bytes(build_docx_bytes(md.read_text(encoding="utf-8"), preset))
            created += 1
        print(f"OK: synced templates under {args.root} -> created={created}, skipped={skipped}, total_md={len(md_files)}")
        return 0

    return 2


if __name__ == "__main__":
    raise SystemExit(main())
