#!/usr/bin/env python3
"""Deterministic batch deadline calculator for overseas trademarks.

Computes renewal windows, grace periods, US Section 8/15 maintenance windows,
and opposition deadlines from CSV/JSON input so date math never relies on LLM estimation.
"""

from __future__ import annotations

import argparse
import calendar
import csv
import datetime as dt
import json
import pathlib
import sys
from typing import Any

# Country rules: (term_years, renewal_before_months, grace_months, non_use_years, us_section8)
RENEWAL_RULES: dict[str, tuple[int, int, int, int | None, bool]] = {
    "US": (10, 6, 6, 3, True),
    "EU": (10, 6, 6, 5, False),
    "UK": (10, 6, 6, 5, False),
    "JP": (10, 6, 6, 3, False),
    "KR": (10, 12, 6, 3, False),
    "CA": (10, 6, 6, 3, False),
    "AU": (10, 12, 6, 3, False),
    "SG": (10, 6, 6, 5, False),
    "MADRID": (10, 6, 6, None, False),
}

# Opposition rules: (days_or_months_value, unit, max_extension_note)
OPPOSITION_RULES: dict[str, tuple[int, str, str]] = {
    "US": (30, "days", "可申请延期，最长累计 6 个月（需缴延期费）"),
    "EU": (3, "months", "EUIPO 异议期为公告日起 3 个月，原则不可延期（请以最新 EUIPO 规则复核）"),
    "UK": (2, "months", "公告日起 2 个月，提交 TM7a 通知可延长 1 个月"),
    "JP": (2, "months", "注册公告日起 2 个月（异议后置），不可延期"),
    "KR": (2, "months", "公告日起 2 个月，不可延期"),
    "AU": (2, "months", "公告日起 2 个月，特殊事由可申请延期"),
    "SG": (2, "months", "公告日起 2 个月，可申请延期"),
}

COUNTRY_ALIASES = {
    "美国": "US", "USA": "US", "USPTO": "US",
    "欧盟": "EU", "EUIPO": "EU", "EUTM": "EU",
    "英国": "UK", "GB": "UK", "UKIPO": "UK",
    "日本": "JP", "JPO": "JP",
    "韩国": "KR", "KIPO": "KR",
    "加拿大": "CA", "CIPO": "CA",
    "澳大利亚": "AU", "澳洲": "AU",
    "新加坡": "SG", "IPOS": "SG",
    "马德里": "MADRID", "WIPO": "MADRID",
}


def normalize_country(raw: str) -> str:
    key = raw.strip().upper()
    return COUNTRY_ALIASES.get(raw.strip(), COUNTRY_ALIASES.get(key, key))


def add_months(d: dt.date, months: int) -> dt.date:
    month_idx = d.month - 1 + months
    year = d.year + month_idx // 12
    month = month_idx % 12 + 1
    day = min(d.day, calendar.monthrange(year, month)[1])
    return dt.date(year, month, day)


def add_years(d: dt.date, years: int) -> dt.date:
    return add_months(d, years * 12)


def parse_date(raw: str) -> dt.date:
    return dt.date.fromisoformat(raw.strip()[:10])


def risk_level(days_left: int, in_grace: bool = False) -> str:
    if days_left < 0:
        return "🔴 已过期/失权风险"
    if in_grace or days_left <= 30:
        return "🔴 极高（≤30天或宽展期）"
    if days_left <= 90:
        return "🟠 高（≤90天）"
    if days_left <= 180:
        return "🟡 中（≤180天）"
    return "🟢 正常（>180天）"


def assess_record(rec: dict[str, Any], today: dt.date) -> dict[str, Any]:
    country = normalize_country(str(rec.get("country", "")))
    mode = str(rec.get("mode", "renewal")).strip().lower()
    mark = str(rec.get("mark") or rec.get("trademark") or "").strip()
    reg_no = str(rec.get("reg_no") or rec.get("number") or "").strip()

    if mode == "opposition":
        pub_raw = str(rec.get("publication_date") or rec.get("date") or "").strip()
        pub_date = parse_date(pub_raw)
        if country not in OPPOSITION_RULES:
            return {"mark": mark, "reg_no": reg_no, "country": country, "mode": "opposition", "error": f"不支持的异议法域: {country}"}
        val, unit, ext_note = OPPOSITION_RULES[country]
        deadline = pub_date + dt.timedelta(days=val) if unit == "days" else add_months(pub_date, val)
        days_left = (deadline - today).days
        return {
            "mark": mark,
            "reg_no": reg_no,
            "country": country,
            "mode": "opposition",
            "publication_date": pub_date.isoformat(),
            "deadline": deadline.isoformat(),
            "days_left": days_left,
            "risk": risk_level(days_left),
            "note": ext_note,
        }

    # Default: renewal + US Section 8/15 check
    if country not in RENEWAL_RULES:
        return {"mark": mark, "reg_no": reg_no, "country": country, "mode": "renewal", "error": f"不支持的续展法域: {country}"}

    term_years, before_months, grace_months, non_use_years, has_us_sec8 = RENEWAL_RULES[country]
    expiry_raw = str(rec.get("expiry_date") or "").strip()
    reg_raw = str(rec.get("registration_date") or rec.get("date") or "").strip()

    if expiry_raw:
        expiry = parse_date(expiry_raw)
        reg_date = parse_date(reg_raw) if reg_raw else add_years(expiry, -term_years)
    elif reg_raw:
        reg_date = parse_date(reg_raw)
        expiry = add_years(reg_date, term_years)
    else:
        return {"mark": mark, "reg_no": reg_no, "country": country, "mode": "renewal", "error": "缺少 registration_date 或 expiry_date"}

    window_open = add_months(expiry, -before_months)
    grace_end = add_months(expiry, grace_months)
    days_to_expiry = (expiry - today).days
    days_to_grace_end = (grace_end - today).days
    in_grace = days_to_expiry < 0 <= days_to_grace_end

    notes: list[str] = []
    if in_grace:
        notes.append(f"已进入宽展期（截止 {grace_end.isoformat()}，须缴滞纳金）")
    if non_use_years:
        notes.append(f"连续 {non_use_years} 年不使用面临撤三/撤销风险")

    sec8_info = None
    if has_us_sec8:
        sec8_start = add_years(reg_date, 5)
        sec8_end = add_years(reg_date, 6)
        sec8_grace = add_months(sec8_end, 6)
        sec8_info = {
            "window_start": sec8_start.isoformat(),
            "window_end": sec8_end.isoformat(),
            "grace_end": sec8_grace.isoformat(),
        }
        days_to_sec8 = (sec8_end - today).days
        if -180 <= days_to_sec8 <= 365:
            notes.append(f"美国 Section 8/15 窗口：{sec8_start.isoformat()} 至 {sec8_end.isoformat()}（宽展至 {sec8_grace.isoformat()}）")

    effective_days = days_to_grace_end if in_grace else days_to_expiry
    return {
        "mark": mark,
        "reg_no": reg_no,
        "country": country,
        "mode": "renewal",
        "registration_date": reg_date.isoformat(),
        "renewal_window_open": window_open.isoformat(),
        "expiry_date": expiry.isoformat(),
        "grace_end": grace_end.isoformat(),
        "days_left": effective_days,
        "in_grace": in_grace,
        "risk": risk_level(effective_days, in_grace=in_grace),
        "us_section_8": sec8_info,
        "note": "；".join(notes),
    }


def load_records(path: pathlib.Path) -> list[dict[str, Any]]:
    if path.suffix.lower() == ".json":
        data = json.loads(path.read_text(encoding="utf-8"))
        return data if isinstance(data, list) else [data]
    with path.open("r", encoding="utf-8-sig", newline="") as f:
        return list(csv.DictReader(f))


def render_markdown(results: list[dict[str, Any]], today: dt.date) -> str:
    lines = [
        f"# 海外商标期限批量核查报告（基准日：{today.isoformat()}）",
        "",
        "| 商标 | 注册/申请号 | 法域 | 类型 | 关键截止日 | 剩余天数 | 风险等级 | 备注 |",
        "|---|---|---|---|---|---:|---|---|",
    ]
    for r in results:
        if "error" in r:
            lines.append(f"| {r.get('mark','')} | {r.get('reg_no','')} | {r.get('country','')} | {r.get('mode','')} | - | - | ⚠️ 数据异常 | {r['error']} |")
            continue
        due = r.get("deadline") or r.get("expiry_date")
        lines.append(
            f"| {r['mark']} | {r['reg_no']} | {r['country']} | {r['mode']} | {due} | {r['days_left']} | {r['risk']} | {r['note']} |"
        )
    lines.append("")
    lines.append("> 注：法定宽展期、官费及节假日顺延规则以目标国商标局最新官方公告为准，办理前须与当地代理人确认。")
    return "\n".join(lines) + "\n"


def main() -> int:
    parser = argparse.ArgumentParser(description="Batch overseas trademark renewal & opposition deadline calculator")
    parser.add_argument("--input", type=pathlib.Path, help="Input CSV or JSON file for batch processing")
    parser.add_argument("--country", help="Single-record country code or Chinese name (e.g. US, EU, 美国)")
    parser.add_argument("--mark", default="", help="Trademark name")
    parser.add_argument("--reg-no", default="", help="Registration or application number")
    parser.add_argument("--mode", choices=["renewal", "opposition"], default="renewal")
    parser.add_argument("--date", help="Registration date (renewal) or publication date (opposition), YYYY-MM-DD")
    parser.add_argument("--expiry", help="Optional explicit expiry date, YYYY-MM-DD")
    parser.add_argument("--today", default=dt.date.today().isoformat(), help="Reference date YYYY-MM-DD")
    parser.add_argument("--format", choices=["markdown", "json"], default="markdown")
    parser.add_argument("--output", type=pathlib.Path, help="Optional output file path")
    args = parser.parse_args()

    today = parse_date(args.today)
    if args.input:
        records = load_records(args.input)
    elif args.country and (args.date or args.expiry):
        records = [{
            "mark": args.mark,
            "reg_no": args.reg_no,
            "country": args.country,
            "mode": args.mode,
            "date": args.date or "",
            "expiry_date": args.expiry or "",
        }]
    else:
        parser.error("Provide --input <file> or --country with --date/--expiry")

    results = [assess_record(r, today) for r in records]
    out_text = (
        json.dumps(results, ensure_ascii=False, indent=2) + "\n"
        if args.format == "json"
        else render_markdown(results, today)
    )
    if args.output:
        args.output.write_text(out_text, encoding="utf-8")
    else:
        sys.stdout.write(out_text)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
