#!/usr/bin/env python3
"""Batch cross-border vendor agreement renewal & gap tracker.

Zero third-party dependencies; compatible with macOS system Python 3.9+.
Expected CSV columns:
  vendor,agreement_type,status,effective_date,expiration_date,auto_renew,notice_days,handles_personal_data,surviving_obligations
Calculates:
  - Auto-renewal opt-out notice cutoff date (expiration_date - notice_days)
  - Urgent expiration / opt-out warnings within --warn-days (default 90)
  - Per-vendor agreement gap alerts (e.g., MSA present + handles personal data but missing DPA)
  - Expired agreements with active surviving obligations
"""
from __future__ import annotations

import argparse
import csv
import datetime as dt
import json
from collections import defaultdict
from pathlib import Path
from typing import Any, Dict, List, Optional


def parse_date(raw: str) -> Optional[dt.date]:
    text = (raw or "").strip()
    if not text:
        return None
    return dt.date.fromisoformat(text)


def parse_bool(raw: str) -> bool:
    return (raw or "").strip().lower() in {"1", "true", "yes", "y", "是"}


def analyze_vendors(rows: List[Dict[str, str]], today: dt.date, warn_days: int) -> Dict[str, Any]:
    alerts: List[Dict[str, Any]] = []
    by_vendor: Dict[str, List[Dict[str, Any]]] = defaultdict(list)

    for row in rows:
        vendor = (row.get("vendor") or "").strip()
        atype = (row.get("agreement_type") or "").strip().upper()
        status = (row.get("status") or "").strip()
        exp = parse_date(row.get("expiration_date") or "")
        auto_renew = parse_bool(row.get("auto_renew") or "")
        notice_days = int((row.get("notice_days") or "0").strip() or 0)
        handles_pd = parse_bool(row.get("handles_personal_data") or "")
        surviving = (row.get("surviving_obligations") or "").strip()

        opt_out_cutoff = (exp - dt.timedelta(days=notice_days)) if (exp and auto_renew and notice_days > 0) else None
        days_to_exp = (exp - today).days if exp else None
        days_to_cutoff = (opt_out_cutoff - today).days if opt_out_cutoff else None

        rec = {
            "vendor": vendor,
            "agreement_type": atype,
            "status": status,
            "expiration_date": exp.isoformat() if exp else None,
            "auto_renew": auto_renew,
            "notice_days": notice_days,
            "opt_out_cutoff": opt_out_cutoff.isoformat() if opt_out_cutoff else None,
            "days_to_expiration": days_to_exp,
            "days_to_opt_out_cutoff": days_to_cutoff,
            "handles_personal_data": handles_pd,
            "surviving_obligations": surviving,
        }
        by_vendor[vendor].append(rec)

        if status.lower() == "active":
            if days_to_cutoff is not None and days_to_cutoff <= warn_days:
                sev = "CRITICAL" if days_to_cutoff <= 14 else "HIGH"
                alerts.append(
                    {
                        "severity": sev,
                        "vendor": vendor,
                        "agreement_type": atype,
                        "issue": (
                            f"自动续约反对通知红线日为 {opt_out_cutoff.isoformat()} "
                            f"（距今 {days_to_cutoff} 天；合同到期日 {exp.isoformat()}）"
                        ),
                    }
                )
            elif days_to_exp is not None and days_to_exp <= warn_days:
                sev = "CRITICAL" if days_to_exp <= 14 else "HIGH"
                alerts.append(
                    {
                        "severity": sev,
                        "vendor": vendor,
                        "agreement_type": atype,
                        "issue": f"协议将于 {exp.isoformat()} 到期（距今 {days_to_exp} 天）",
                    }
                )
        elif status.lower() == "expired" and surviving:
            alerts.append(
                {
                    "severity": "MEDIUM",
                    "vendor": vendor,
                    "agreement_type": atype,
                    "issue": f"协议已过期但仍存在存续义务：{surviving}",
                }
            )
        elif status.lower() in {"pending signature", "in negotiation"}:
            alerts.append(
                {
                    "severity": "HIGH",
                    "vendor": vendor,
                    "agreement_type": atype,
                    "issue": f"协议尚未完成双签生效（当前状态：{status}）",
                }
            )

    gap_alerts: List[Dict[str, Any]] = []
    for vendor, recs in by_vendor.items():
        active_types = {r["agreement_type"] for r in recs if r["status"].lower() == "active"}
        any_pd = any(r["handles_personal_data"] for r in recs)
        if "MSA" in active_types and any_pd and "DPA" not in active_types:
            gap_alerts.append(
                {
                    "severity": "CRITICAL",
                    "vendor": vendor,
                    "agreement_type": "DPA",
                    "issue": "存在有效 MSA 且供应商处理个人数据，但缺失有效 DPA",
                }
            )
        if "SOW" in active_types and "MSA" not in active_types:
            gap_alerts.append(
                {
                    "severity": "HIGH",
                    "vendor": vendor,
                    "agreement_type": "MSA",
                    "issue": "存在有效 SOW 但未找到对应有效 MSA",
                }
            )

    all_alerts = gap_alerts + alerts
    sev_order = {"CRITICAL": 0, "HIGH": 1, "MEDIUM": 2, "LOW": 3}
    all_alerts.sort(key=lambda x: sev_order.get(x["severity"], 9))

    return {
        "as_of": today.isoformat(),
        "warn_days": warn_days,
        "vendors_checked": len(by_vendor),
        "agreements_checked": len(rows),
        "alerts_count": len(all_alerts),
        "alerts": all_alerts,
    }


def format_markdown(result: Dict[str, Any]) -> str:
    lines = [
        f"## Vendor Agreement Renewal & Gap Audit (As of {result['as_of']})",
        "",
        f"- **Vendors Checked**: {result['vendors_checked']} | **Agreements Checked**: {result['agreements_checked']} | **Alerts**: {result['alerts_count']}",
        "",
        "| Severity | Vendor | Agreement | Issue |",
        "| --- | --- | --- | --- |",
    ]
    for item in result["alerts"]:
        lines.append(
            f"| {item['severity']} | {item['vendor']} | {item['agreement_type']} | {item['issue']} |"
        )
    return "\n".join(lines)


def main() -> int:
    parser = argparse.ArgumentParser(
        description="Batch cross-border vendor agreement renewal & gap tracker"
    )
    parser.add_argument("--input", required=True, help="Vendor agreements CSV path")
    parser.add_argument("--today", default=dt.date.today().isoformat(), help="Reference date YYYY-MM-DD")
    parser.add_argument("--warn-days", type=int, default=90, help="Warning window in days (default 90)")
    parser.add_argument("--format", choices=["json", "markdown"], default="json")
    args = parser.parse_args()

    today = dt.date.fromisoformat(args.today)
    with Path(args.input).open("r", encoding="utf-8-sig", newline="") as fh:
        rows = list(csv.DictReader(fh))

    result = analyze_vendors(rows, today, args.warn_days)
    if args.format == "markdown":
        print(format_markdown(result))
    else:
        print(json.dumps(result, ensure_ascii=False, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
