#!/usr/bin/env python3
"""Deterministic offline validator for Web3 frozen-card response packs & OTC transaction logs.

Zero third-party dependencies; compatible with Python 3.9+.

Subcommands:
1. check-pack --input <pack.json>
   Validates completeness of frozen-card appeal materials and flags criminal escalation red flags.
2. scan-otc --input <trades.json|trades.csv> [--market-rate 7.25]
   Batch-scans OTC transaction logs for high-risk patterns (price deviation > 3%, third-party payer,
   high frequency, late-night clustering, cash/offline settlement).
"""

from __future__ import annotations

import argparse
import csv
import json
import sys
from pathlib import Path
from typing import Any

REQUIRED_EVIDENCE = [
    ("id_card", "申请人身份证复印件"),
    ("bank_statement_stamped", "加盖银行章的近6-12个月完整银行流水"),
    ("freeze_notice", "银行冻结信息查询单/冻结通知凭证"),
    ("exchange_kyc", "交易平台实名认证页截图"),
    ("order_details", "涉案订单完整详情页"),
    ("chat_records", "交易全程聊天记录与实名核对截图"),
    ("income_proof", "合法收入/初始资金来源证明"),
]

CRIMINAL_RED_FLAGS = [
    ("used_other_person_card", "使用亲属/他人银行卡收付资金（显著加重帮信/掩隐主观明知推定）"),
    ("offline_cash_trade", "存在线下现金交付或绕开正规实名平台私下撮合"),
    ("abnormal_price_spread", "存在明显偏离市场公允价的高额价差套利"),
    ("high_frequency_merchant", "长期高频买卖/职业U商做市模式"),
    ("split_transfer_on_request", "配合对手方要求拆分转账或代转第三方账户"),
    ("prior_freeze_continued", "此前已发生涉诈冻卡仍继续同类异常交易"),
]


def check_pack(data: dict[str, Any]) -> dict[str, Any]:
    evidence = data.get("evidence", {})
    flags = data.get("risk_flags", {})
    missing = []
    present = []
    for key, label in REQUIRED_EVIDENCE:
        if evidence.get(key):
            present.append({"key": key, "label": label})
        else:
            missing.append({"key": key, "label": label})

    triggered_flags = []
    for key, desc in CRIMINAL_RED_FLAGS:
        if flags.get(key):
            triggered_flags.append({"key": key, "severity": "CRITICAL", "description": desc})

    completeness_pct = round(len(present) / len(REQUIRED_EVIDENCE) * 100, 1)
    if triggered_flags:
        status = "CRIMINAL_ESCALATION_HOLD"
        recommendation = "触发刑事高危红旗：切勿直接寄送或单身赴异地做笔录，必须先由刑辩律师评估帮信罪/掩隐罪风险。"
    elif missing:
        status = "INCOMPLETE_MATERIALS"
        recommendation = f"尚缺 {len(missing)} 项核心申诉材料，建议补齐后再向办案机关提交书面说明。"
    else:
        status = "READY_FOR_LAWYER_REVIEW"
        recommendation = "基础申诉材料齐全且未见典型刑事红旗，可由律师复核后提交书面情况说明。"

    return {
        "mode": "check-pack",
        "status": status,
        "completeness_pct": completeness_pct,
        "present_count": len(present),
        "missing_count": len(missing),
        "missing_items": missing,
        "criminal_red_flags": triggered_flags,
        "recommendation": recommendation,
    }


def load_trades(path: Path) -> list[dict[str, Any]]:
    if path.suffix.lower() == ".json":
        raw = json.loads(path.read_text(encoding="utf-8"))
        if not isinstance(raw, list):
            raise ValueError("JSON trade log must be a list of trade objects.")
        return raw
    if path.suffix.lower() == ".csv":
        with path.open("r", encoding="utf-8-sig", newline="") as fh:
            return list(csv.DictReader(fh))
    raise ValueError("Unsupported file format; use .json or .csv")


def to_bool(val: Any) -> bool:
    if isinstance(val, bool):
        return val
    return str(val or "").strip().lower() in {"1", "true", "yes", "y", "是"}


def scan_otc(trades: list[dict[str, Any]], market_rate: float) -> dict[str, Any]:
    findings: list[dict[str, Any]] = []
    total_cny = 0.0
    third_party_count = 0
    offline_count = 0
    late_night_count = 0
    price_anomaly_count = 0

    for idx, row in enumerate(trades, 1):
        order_id = str(row.get("order_id") or f"ROW-{idx}")
        amount_cny = float(row.get("amount_cny") or 0.0)
        unit_price = float(row.get("unit_price") or market_rate)
        total_cny += amount_cny
        row_flags: list[str] = []

        if market_rate > 0:
            deviation = abs(unit_price - market_rate) / market_rate
            if deviation > 0.03:
                price_anomaly_count += 1
                row_flags.append(f"PRICE_DEVIATION_{round(deviation*100, 2)}%")

        if to_bool(row.get("third_party_payer")):
            third_party_count += 1
            row_flags.append("THIRD_PARTY_NON_REALNAME_PAYER")

        channel = str(row.get("channel") or "").strip().lower()
        if channel in {"offline", "cash", "telegram", "wechat_private", "线下", "现金", "私下"}:
            offline_count += 1
            row_flags.append(f"HIGH_RISK_CHANNEL:{channel}")

        ts = str(row.get("timestamp") or "")
        if len(ts) >= 13 and ts[11:13].isdigit():
            hour = int(ts[11:13])
            if 0 <= hour < 6:
                late_night_count += 1
                row_flags.append("LATE_NIGHT_00_06")

        if row_flags:
            findings.append(
                {
                    "order_id": order_id,
                    "amount_cny": round(amount_cny, 2),
                    "unit_price": unit_price,
                    "flags": row_flags,
                }
            )

    summary_flags: list[str] = []
    if len(trades) >= 20:
        summary_flags.append(f"HIGH_FREQUENCY_COUNT:{len(trades)}_TRADES")
    if third_party_count > 0:
        summary_flags.append(f"THIRD_PARTY_PAYER_DETECTED:{third_party_count}")
    if offline_count > 0:
        summary_flags.append(f"OFFLINE_OR_PRIVATE_CHANNEL:{offline_count}")
    if price_anomaly_count > 0:
        summary_flags.append(f"ABNORMAL_PRICE_SPREAD:{price_anomaly_count}")

    risk_level = "LOW"
    if third_party_count > 0 or offline_count > 0 or price_anomaly_count >= 2:
        risk_level = "HIGH"
    elif findings or len(trades) >= 20:
        risk_level = "MEDIUM"

    return {
        "mode": "scan-otc",
        "total_trades": len(trades),
        "total_amount_cny": round(total_cny, 2),
        "reference_market_rate": market_rate,
        "risk_level": risk_level,
        "summary_flags": summary_flags,
        "stats": {
            "price_anomaly_count": price_anomaly_count,
            "third_party_payer_count": third_party_count,
            "offline_channel_count": offline_count,
            "late_night_count": late_night_count,
        },
        "flagged_orders": findings,
    }


def main() -> int:
    parser = argparse.ArgumentParser(description="Web3 Frozen-Card & OTC Evidence Checker")
    sub = parser.add_subparsers(dest="cmd", required=True)

    p1 = sub.add_parser("check-pack", help="Validate frozen-card response pack JSON")
    p1.add_argument("--input", required=True, help="Path to pack JSON")

    p2 = sub.add_parser("scan-otc", help="Batch-scan OTC trade logs (.json or .csv)")
    p2.add_argument("--input", required=True, help="Path to trades JSON or CSV")
    p2.add_argument("--market-rate", type=float, default=7.25, help="Reference CNY/USDT rate")

    args = parser.parse_args()
    if args.cmd == "check-pack":
        data = json.loads(Path(args.input).read_text(encoding="utf-8"))
        out = check_pack(data)
    else:
        trades = load_trades(Path(args.input))
        out = scan_otc(trades, args.market_rate)

    print(json.dumps(out, ensure_ascii=False, indent=2))
    return 0


if __name__ == "__main__":
    sys.exit(main())
