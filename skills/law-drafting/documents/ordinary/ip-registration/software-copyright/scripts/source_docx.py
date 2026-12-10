"""Build and structurally verify source-code DOCX bytes; do not render or paginate.

Layout adapted from dsh-copyright-kit (365dc4b52e3395e7de2a0ea5b99455af17a33dd0),
Copyright (c) 2026 温州深鲸智能科技有限公司 (DeepWhale), MIT.
"""

import re
import unicodedata
from io import BytesIO

from docx import Document
from docx.enum.text import WD_TAB_ALIGNMENT
from docx.opc.constants import RELATIONSHIP_TYPE as RT
from docx.oxml import OxmlElement
from docx.oxml.ns import qn
from docx.shared import Mm, Pt

_MAX_LINES = 50
_FONT_PT = 9
_LINE_PT = 13.6
# XML 1.0 characters, excluding CR and LF (list boundaries already delimit rows).
_INVALID_ROW_CHAR = re.compile(r"[^\t\x20-\ud7ff\ue000-\ufffd\U00010000-\U0010ffff]")
_TEXT_TAG = qn("w:t")


def _validate(software_name, version, pages):
    for value in (software_name, version):
        if (
            not isinstance(value, str)
            or not value.strip()
            or _INVALID_ROW_CHAR.search(value)
            or any(char in value for char in "\t\x85\u2028\u2029")
        ):
            raise ValueError("软件名称和版本必须为非空的单行文本，不得含制表符或无效字符。")
    if not isinstance(pages, list) or not pages:
        raise ValueError("源程序至少需要一个计划页。")
    for page_index, page in enumerate(pages, 1):
        if not isinstance(page, list) or not 1 <= len(page) <= _MAX_LINES:
            raise ValueError(f"第 {page_index} 个计划页必须包含 1 至 {_MAX_LINES} 行。")
        for row_index, row in enumerate(page, 1):
            if not isinstance(row, str) or _INVALID_ROW_CHAR.search(row):
                raise ValueError(f"第 {page_index} 个计划页第 {row_index} 行不是有效的单行源码文本。")


def _set_font(run, latin_font):
    run.font.name = latin_font
    run.font.size = Pt(_FONT_PT)
    properties = run._element.get_or_add_rPr()
    fonts = properties.get_or_add_rFonts()
    fonts.set(qn("w:eastAsia"), "宋体")
    fonts.set(qn("w:cs"), latin_font)
    size_cs = OxmlElement("w:szCs")
    size_cs.set(qn("w:val"), str(_FONT_PT * 2))
    properties.append(size_cs)


def _fixed_spacing(paragraph):
    fmt = paragraph.paragraph_format
    fmt.line_spacing = Pt(_LINE_PT)  # A length sets w:lineRule="exact".
    fmt.space_before = Pt(0)
    fmt.space_after = Pt(0)
    fmt.widow_control = False


def _document(software_name, version, pages):
    doc = Document()
    section = doc.sections[0]
    section.page_width, section.page_height = Mm(210), Mm(297)
    section.top_margin = section.bottom_margin = Mm(20)
    section.left_margin = section.right_margin = Mm(25)
    section.header_distance = section.footer_distance = Mm(10)
    section.different_first_page_header_footer = False
    # Do not let the template's East Asian document grid override exact spacing.
    grid = section._sectPr.find(qn("w:docGrid"))
    if grid is not None:
        section._sectPr.remove(grid)

    header = section.header.paragraphs[0]
    header.style = "Normal"  # The built-in Header style supplies other tab stops.
    _fixed_spacing(header)
    usable_width = section.page_width - section.left_margin - section.right_margin
    header.paragraph_format.tab_stops.add_tab_stop(usable_width, WD_TAB_ALIGNMENT.RIGHT)
    for text in (f"{software_name} {version}", "\t"):
        _set_font(header.add_run(text), "Times New Roman")
    page_field = OxmlElement("w:fldSimple")
    page_field.set(qn("w:instr"), " PAGE ")
    cached_result = header.add_run("1")
    _set_font(cached_result, "Times New Roman")
    page_field.append(cached_result._element)
    header._p.append(page_field)

    for page_index, page in enumerate(pages):
        for row_index, row in enumerate(page):
            paragraph = doc.add_paragraph()
            _fixed_spacing(paragraph)
            if page_index and not row_index:
                paragraph.paragraph_format.page_break_before = True
            _set_font(paragraph.add_run(row), "Consolas")
    return doc


def build_docx(software_name: str, version: str, pages: list[list[str]]) -> bytes:
    """Return a DOCX containing one paragraph per supplied physical source line."""
    _validate(software_name, version, pages)
    output = BytesIO()
    _document(software_name, version, pages).save(output)
    return output.getvalue()


def _same_structure(actual, expected):
    # Compare the formatter's own schema, not serialized prefixes/indentation.
    # In particular, do not normalize whitespace in literal w:t elements.
    if actual.tag != expected.tag or actual.attrib != expected.attrib or len(actual) != len(expected):
        return False
    if actual.tag == _TEXT_TAG:
        if actual.text != expected.text:
            return False
    elif (actual.text or "").strip() != (expected.text or "").strip():
        return False
    return all(_same_structure(a, b) for a, b in zip(actual, expected))


def _estimated_columns(text):
    columns = 0
    for char in text:
        if char == "\t":
            columns += 8 - columns % 8
        elif not unicodedata.combining(char):
            columns += 2 if unicodedata.east_asian_width(char) in "FW" else 1
    return columns


def verify_docx(content: bytes, software_name: str, version: str, pages: list[list[str]]) -> dict:
    """Read back a generated draft and reject structural changes with ValueError.

    Intentionally strict about document structure and formatting. This checks
    generator output, not a potentially reformatted copy saved by an editor.
    """
    _validate(software_name, version, pages)
    if not isinstance(content, bytes):
        raise ValueError("DOCX 内容必须是二进制数据。")
    try:
        actual = Document(BytesIO(content))
    except Exception:
        raise ValueError("无法读回源程序 DOCX。") from None

    expected = _document(software_name, version, pages)
    actual_root, expected_root = actual._element, expected._element
    actual_body, expected_body = actual_root.body, expected_root.body
    if (
        actual_root.tag != expected_root.tag
        or actual_root.attrib != expected_root.attrib
        or len(actual_root) != 1
        or actual_body is None
        or [node.tag for node in actual_body] != [node.tag for node in expected_body]
    ):
        raise ValueError("DOCX 正文元素或段落数量与计划不符。")
    if not _same_structure(actual_body[-1], expected_body[-1]):
        raise ValueError("DOCX 页设置或页眉引用与计划不符。")
    try:
        actual_header = actual.sections[0].header._element
        # Use existing parts rather than the properties that create defaults if absent.
        actual_styles = actual.part.part_related_by(RT.STYLES).element
        actual_settings = actual.part.part_related_by(RT.SETTINGS).element
    except Exception:
        raise ValueError("无法读回 DOCX 页眉或版式设置。") from None
    if not _same_structure(actual_header, expected.sections[0].header._element):
        raise ValueError("DOCX 页眉文字、右侧制表位或 PAGE 域与计划不符。")
    if not _same_structure(actual_styles, expected.styles.element) or not _same_structure(
        actual_settings, expected.settings.element
    ):
        raise ValueError("DOCX 默认样式或版式设置与计划不符。")

    rows = iter(zip(actual.paragraphs, expected_body))
    for page_index, page in enumerate(pages, 1):
        for row_index, row in enumerate(page, 1):
            paragraph, expected_xml = next(rows)
            if not _same_structure(paragraph._p, expected_xml) or paragraph.text != row:
                raise ValueError(
                    f"DOCX 第 {page_index} 个计划页第 {row_index} 行的文字、格式或分页标记与计划不符。"
                )

    # Conservative hint only: fonts, tab widths and shaping depend on the renderer.
    long_rows = sum(_estimated_columns(row) > 80 for page in pages for row in page)
    warnings = []
    if long_rows:
        warnings.append(f"按字符宽度估算，有 {long_rows} 行源码可能换行；未核验渲染版式。")
    if _estimated_columns(f"{software_name} {version}") > 72:
        warnings.append("按字符宽度估算，页眉文字可能换行或影响页码位置；未核验渲染版式。")
    return {
        "plannedPages": len(pages),
        "linesPerPlannedPage": [len(page) for page in pages],
        "structureVerified": True,
        "renderedLayoutVerified": False,
        "layoutWarnings": warnings,
    }
