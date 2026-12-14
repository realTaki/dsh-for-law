#!/usr/bin/env python3
"""Deterministic GDPR Art. 33/34 & ENISA severity calculator.

Calculates SE = (DPC * EI) + CB with hard DPC [1.0, 4.0] capping, borderline
threshold warnings (+/-0.25), 72h / DPA deadline countdown, T0 gap validation,
and Art. 33 / Art. 34 / AI Act Art. 62 obligation flags.
"""

from __future__ import annotations

import argparse
import datetime as dt
import json
import pathlib
import sys
from typing import Any

DPC_BASE = {"simple": 1.0, "behavioral": 2.0, "financial": 3.0, "sensitive": 4.0}
EI_MAP = {"negligible": 0.25, "limited": 0.50, "significant": 0.75, "maximum": 1.00}


def parse_iso(ts: str) -> dt.datetime:
    s = ts.strip()
    if s.endswith("Z"):
        s = s[:-1] + "+00:00"
    parsed = dt.datetime.fromisoformat(s)
    if parsed.tzinfo is None:
        parsed = parsed.replace(tzinfo=dt.timezone.utc)
    return parsed


def evaluate(data: dict[str, Any], now: dt.datetime) -> dict[str, Any]:
    role = str(data.get("role", "controller")).lower()
    cat = str(data.get("data_category", "simple")).lower()
    ei_key = str(data.get("ease_of_identification", "significant")).lower()

    dpc_raw = DPC_BASE.get(cat, 1.0) + float(data.get("dpc_adjustment", 0.0))
    dpc = max(1.0, min(4.0, dpc_raw))
    dpc_capped_excess = round(dpc_raw - 4.0, 2) if dpc_raw > 4.0 else 0.0

    ei = EI_MAP.get(ei_key, 0.75)

    cb = 0.0
    cb += float(data.get("cb_confidentiality", 0.0))
    cb += float(data.get("cb_integrity", 0.0))
    cb += float(data.get("cb_availability", 0.0))
    if data.get("malicious_intent"):
        cb += 0.50
    cb = min(2.0, round(cb, 2))

    se = round((dpc * ei) + cb, 2)

    if se < 2.0:
        severity = "LOW"
        notify_sa = False
        notify_subjects = False
    elif se < 3.0:
        severity = "MEDIUM"
        notify_sa = True
        notify_subjects = False
    elif se < 4.0:
        severity = "HIGH"
        notify_sa = True
        notify_subjects = True
    else:
        severity = "VERY HIGH"
        notify_sa = True
        notify_subjects = True

    borderline_warnings: list[str] = []
    for threshold, label in [(2.0, "LOW/MEDIUM"), (3.0, "MEDIUM/HIGH"), (4.0, "HIGH/VERY HIGH")]:
        if abs(se - threshold) <= 0.25:
            borderline_warnings.append(f"SE={se} 紧邻 {label} 临界值 ({threshold})，须由 DPO/律师复核并充分留痕")

    flags: list[str] = []
    if int(data.get("subject_count", 0)) > 100:
        flags.append("SCALE (>100人，监管审查强度上升)")
    if data.get("encrypted_key_secure"):
        flags.append("ENCRYPTED (强加密且密钥未泄，可能豁免 Art.34 个人通知，仍须内部留痕)")
    if data.get("vulnerable_subjects"):
        flags.append("VULNERABLE (涉及未成年人/患者等弱势群体，建议从严升级)")
    if data.get("cross_border_eu"):
        if data.get("has_eu_establishment", True):
            flags.append("CROSS-BORDER (有欧盟主设立机构：适用一站式机制，向 Lead SA 通报)")
        else:
            flags.append("CROSS-BORDER-NO-OSS (无欧盟设立机构：不适用一站式，须向各受影响成员国监管机构分别通报)")
    if data.get("uk_subjects"):
        flags.append("UK SUBJECTS (涉及英国居民：须单独评估并向英国 ICO 通报)")
    if data.get("ai_system_involved"):
        flags.append("AI SYSTEM (涉及 AI 系统：并行核查 EU AI Act Art.62 15日严重事件通报)")

    t0_str = data.get("t0")
    suspicion_str = data.get("suspicion_time")
    dpa_hours = data.get("dpa_deadline_hours")
    clock: dict[str, Any] = {}
    t0_warnings: list[str] = []

    if t0_str:
        t0 = parse_iso(t0_str)
        statutory_deadline = t0 + dt.timedelta(hours=72)
        remaining_h = round((statutory_deadline - now).total_seconds() / 3600.0, 2)
        clock["t0"] = t0.isoformat()
        clock["statutory_72h_deadline"] = statutory_deadline.isoformat()
        clock["statutory_remaining_hours"] = remaining_h
        clock["emergency_mode"] = remaining_h < 12.0

        if dpa_hours is not None:
            dpa_deadline = t0 + dt.timedelta(hours=float(dpa_hours))
            dpa_rem = round((dpa_deadline - now).total_seconds() / 3600.0, 2)
            clock["dpa_deadline"] = dpa_deadline.isoformat()
            clock["dpa_remaining_hours"] = dpa_rem
            if dpa_rem < 12.0:
                clock["emergency_mode"] = True

        if suspicion_str:
            susp = parse_iso(suspicion_str)
            gap_h = round((t0 - susp).total_seconds() / 3600.0, 2)
            clock["suspicion_to_t0_hours"] = gap_h
            if gap_h > 48:
                t0_warnings.append(f"从怀疑到确认 T0 间隔 {gap_h} 小时（>48h），极易遭监管机构质询延误调查，必须留存详细调查日志")
            elif gap_h > 24:
                t0_warnings.append(f"从怀疑到确认 T0 间隔 {gap_h} 小时（>24h），建议记录期间核查动作以证明无不当延迟")

    track = {
        "controller": "Track A（控制者：执行 ENISA 评估并决定 Art.33/34 通报）",
        "processor": "Track B（处理者：无不当延迟通知控制者，遵守 DPA 较短时限，不直接报监管）",
        "hybrid": "Track A+B（混合角色：双轨并行，切勿混同控制者与处理者通知义务）",
    }.get(role, role)

    if role == "processor":
        notify_sa = False
        notify_subjects = False

    return {
        "role": role,
        "track": track,
        "scores": {
            "dpc": dpc,
            "dpc_capped_excess": dpc_capped_excess,
            "ei": ei,
            "cb": cb,
            "se": se,
        },
        "severity": severity,
        "obligations": {
            "notify_controller": role in ("processor", "hybrid"),
            "notify_sa_art33": notify_sa,
            "notify_subjects_art34": notify_subjects,
            "internal_log_art33_5": True,
            "consider_public_notice": se >= 4.0 and role != "processor",
        },
        "clock": clock,
        "borderline_warnings": borderline_warnings,
        "t0_warnings": t0_warnings,
        "flags": flags,
    }


def main() -> int:
    parser = argparse.ArgumentParser(description="GDPR Art. 33/34 & ENISA severity deterministic assessor")
    parser.add_argument("--input", type=pathlib.Path, required=True, help="JSON file with incident facts")
    parser.add_argument("--now", help="Override current UTC ISO timestamp for deterministic testing")
    args = parser.parse_args()

    payload = json.loads(args.input.read_text(encoding="utf-8"))
    now = parse_iso(args.now) if args.now else dt.datetime.now(dt.timezone.utc)
    result = evaluate(payload, now)
    sys.stdout.write(json.dumps(result, ensure_ascii=False, indent=2) + "\n")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
