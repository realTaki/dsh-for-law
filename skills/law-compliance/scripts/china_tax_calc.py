#!/usr/bin/env python3
"""Deterministic China tax calculator (zero-dependency, Python 3.9+).

Covers:
1. iit   - Comprehensive Individual Income Tax (7-tier progressive + special deductions)
2. cit   - Corporate Income Tax (25% / 15% HNTE / 5% Small-Low-Profit cliff check + R&D 100% super-deduction
           + entertainment 60%/0.5% cap + ad/promo 15% cap + charity 12% cap)
3. lat   - Land Appreciation Tax (4-tier progressive with quick-deduction factor)
4. stamp - Stamp Duty + VAT surtaxes (Urban Maintenance 7%/5%/1% + Education 3% + Local Education 2%)
5. batch - Batch calculation from JSON file containing a list of calculation specs.
"""

from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path
from typing import Any

IIT_BRACKETS = [
    (36000.0, 0.03, 0.0),
    (144000.0, 0.10, 2520.0),
    (300000.0, 0.20, 16920.0),
    (420000.0, 0.25, 31920.0),
    (660000.0, 0.30, 52920.0),
    (960000.0, 0.35, 85920.0),
    (float("inf"), 0.45, 181920.0),
]

LAT_BRACKETS = [
    (0.50, 0.30, 0.00),
    (1.00, 0.40, 0.05),
    (2.00, 0.50, 0.15),
    (float("inf"), 0.60, 0.35),
]

STAMP_RATES = {
    "loan": 0.00005,
    "finance_lease": 0.00005,
    "sale": 0.0003,
    "processing": 0.0003,
    "construction": 0.0003,
    "transport": 0.0003,
    "tech": 0.0003,
    "ip_transfer": 0.0003,
    "property_transfer": 0.0005,
    "equity_transfer": 0.0005,
    "lease": 0.001,
    "insurance": 0.001,
    "capital_book": 0.00025,
}


def r2(val: float) -> float:
    return round(val + 1e-12, 2)


def calc_iit(
    annual_salary: float = 0.0,
    annual_labor: float = 0.0,
    annual_royalty: float = 0.0,
    annual_remuneration: float = 0.0,
    social_insurance: float = 0.0,
    special_deductions: float = 0.0,
    other_deductions: float = 0.0,
    basic_deduction: float = 60000.0,
) -> dict[str, Any]:
    labor_net = annual_labor * 0.8
    royalty_net = annual_royalty * 0.8
    remun_net = annual_remuneration * 0.8 * 0.7
    gross_comprehensive = annual_salary + labor_net + royalty_net + remun_net
    taxable = max(
        0.0,
        gross_comprehensive - basic_deduction - social_insurance - special_deductions - other_deductions,
    )
    rate, quick = 0.03, 0.0
    tier = 1
    for idx, (limit, r, q) in enumerate(IIT_BRACKETS, 1):
        if taxable <= limit:
            tier, rate, quick = idx, r, q
            break
    tax = max(0.0, taxable * rate - quick)
    eff_rate = (tax / gross_comprehensive) if gross_comprehensive > 0 else 0.0
    return {
        "type": "iit",
        "gross_comprehensive_income": r2(gross_comprehensive),
        "taxable_income": r2(taxable),
        "tier": tier,
        "marginal_rate": rate,
        "quick_deduction": quick,
        "tax_payable": r2(tax),
        "effective_rate_pct": r2(eff_rate * 100),
    }


def calc_cit(
    revenue: float,
    accounting_profit: float,
    entity_type: str = "general",
    rd_expense: float = 0.0,
    rd_rate: float = 1.0,
    entertainment_expense: float = 0.0,
    ad_expense: float = 0.0,
    ad_cap_rate: float = 0.15,
    charity_expense: float = 0.0,
    other_addbacks: float = 0.0,
    prior_loss_carryforward: float = 0.0,
) -> dict[str, Any]:
    warnings: list[str] = []

    # Entertainment: min(60% of actual, 0.5% of revenue)
    ent_allowed = min(entertainment_expense * 0.60, revenue * 0.005)
    ent_addback = max(0.0, entertainment_expense - ent_allowed)

    # Ad & promo: 15% (or 30% for cosmetics/pharma/beverage) of revenue
    ad_allowed = revenue * ad_cap_rate
    ad_addback = max(0.0, ad_expense - ad_allowed)

    # Charity: 12% of accounting profit
    charity_allowed = max(0.0, accounting_profit) * 0.12
    charity_addback = max(0.0, charity_expense - charity_allowed)

    # R&D super-deduction
    rd_deduction = rd_expense * rd_rate

    taxable = max(
        0.0,
        accounting_profit
        + ent_addback
        + ad_addback
        + charity_addback
        + other_addbacks
        - rd_deduction
        - prior_loss_carryforward,
    )

    rate_map = {
        "general": 0.25,
        "hnte": 0.15,
        "western": 0.15,
        "software_key": 0.10,
        "non_resident": 0.10,
    }
    if entity_type == "small_low_profit":
        if taxable <= 3_000_000.0:
            applied_rate = 0.05
            if taxable >= 2_800_000.0:
                warnings.append(
                    f"CRITICAL_CLIFF_WARNING: Taxable income {r2(taxable)} is close to 3,000,000 RMB small-low-profit cliff."
                )
        else:
            applied_rate = 0.25
            warnings.append(
                f"SMALL_LOW_PROFIT_DISQUALIFIED: Taxable income {r2(taxable)} exceeds 3,000,000 RMB; full amount taxed at 25%."
            )
    else:
        if entity_type not in rate_map:
            raise ValueError(f"Unsupported entity_type: {entity_type}")
        applied_rate = rate_map[entity_type]

    tax = taxable * applied_rate
    return {
        "type": "cit",
        "entity_type": entity_type,
        "revenue": r2(revenue),
        "accounting_profit": r2(accounting_profit),
        "adjustments": {
            "entertainment_allowed": r2(ent_allowed),
            "entertainment_addback": r2(ent_addback),
            "ad_allowed": r2(ad_allowed),
            "ad_addback_carryforward": r2(ad_addback),
            "charity_allowed": r2(charity_allowed),
            "charity_addback_carryforward": r2(charity_addback),
            "rd_super_deduction": r2(rd_deduction),
            "other_addbacks": r2(other_addbacks),
            "prior_loss_carryforward": r2(prior_loss_carryforward),
        },
        "taxable_income": r2(taxable),
        "applied_rate": applied_rate,
        "tax_payable": r2(tax),
        "warnings": warnings,
    }


def calc_lat(transfer_revenue: float, deductible_amount: float) -> dict[str, Any]:
    if deductible_amount <= 0:
        raise ValueError("deductible_amount must be > 0")
    appreciation = max(0.0, transfer_revenue - deductible_amount)
    ratio = appreciation / deductible_amount
    tier, rate, factor = 1, 0.30, 0.0
    for idx, (limit, r, f) in enumerate(LAT_BRACKETS, 1):
        if ratio <= limit:
            tier, rate, factor = idx, r, f
            break
    tax = max(0.0, appreciation * rate - deductible_amount * factor)
    return {
        "type": "lat",
        "transfer_revenue": r2(transfer_revenue),
        "deductible_amount": r2(deductible_amount),
        "appreciation": r2(appreciation),
        "appreciation_ratio_pct": r2(ratio * 100),
        "tier": tier,
        "tax_rate": rate,
        "quick_deduction_factor": factor,
        "tax_payable": r2(tax),
    }


def calc_stamp_and_surtax(
    contract_amount: float = 0.0,
    instrument: str = "sale",
    vat_paid: float = 0.0,
    city_tier: str = "urban",
    small_taxpayer_half: bool = False,
) -> dict[str, Any]:
    if instrument not in STAMP_RATES:
        raise ValueError(f"Unsupported instrument: {instrument}. Valid: {sorted(STAMP_RATES)}")
    city_rates = {"urban": 0.07, "county": 0.05, "rural": 0.01}
    if city_tier not in city_rates:
        raise ValueError(f"Unsupported city_tier: {city_tier}")

    discount = 0.5 if small_taxpayer_half else 1.0
    stamp_duty = contract_amount * STAMP_RATES[instrument] * discount
    urban_tax = vat_paid * city_rates[city_tier] * discount
    edu_surtax = vat_paid * 0.03 * discount
    local_edu_surtax = vat_paid * 0.02 * discount
    total_surtax = urban_tax + edu_surtax + local_edu_surtax
    return {
        "type": "stamp_and_surtax",
        "instrument": instrument,
        "stamp_rate": STAMP_RATES[instrument],
        "small_taxpayer_half_applied": small_taxpayer_half,
        "stamp_duty": r2(stamp_duty),
        "vat_paid": r2(vat_paid),
        "surtaxes": {
            "urban_maintenance": r2(urban_tax),
            "education_surtax": r2(edu_surtax),
            "local_education_surtax": r2(local_edu_surtax),
            "total_surtax": r2(total_surtax),
        },
        "grand_total": r2(stamp_duty + total_surtax),
    }


def run_batch(path: str) -> dict[str, Any]:
    items = json.loads(Path(path).read_text(encoding="utf-8"))
    if not isinstance(items, list):
        raise ValueError("Batch JSON must be a list of calculation objects.")
    results = []
    total_tax = 0.0
    for idx, item in enumerate(items, 1):
        kind = item.get("type")
        params = {k: v for k, v in item.items() if k not in {"type", "label"}}
        if kind == "iit":
            res = calc_iit(**params)
            total_tax += res["tax_payable"]
        elif kind == "cit":
            res = calc_cit(**params)
            total_tax += res["tax_payable"]
        elif kind == "lat":
            res = calc_lat(**params)
            total_tax += res["tax_payable"]
        elif kind in ("stamp", "stamp_and_surtax"):
            res = calc_stamp_and_surtax(**params)
            total_tax += res["grand_total"]
        else:
            raise ValueError(f"Item #{idx}: unsupported type '{kind}'")
        if "label" in item:
            res["label"] = item["label"]
        results.append(res)
    return {"count": len(results), "total_tax_sum": r2(total_tax), "results": results}


def build_parser() -> argparse.ArgumentParser:
    p = argparse.ArgumentParser(description="China Tax Deterministic Calculator (Python 3.9+)")
    sub = p.add_subparsers(dest="cmd", required=True)

    p_iit = sub.add_parser("iit", help="Comprehensive Individual Income Tax")
    p_iit.add_argument("--salary", type=float, default=0.0)
    p_iit.add_argument("--labor", type=float, default=0.0)
    p_iit.add_argument("--royalty", type=float, default=0.0)
    p_iit.add_argument("--remuneration", type=float, default=0.0)
    p_iit.add_argument("--social", type=float, default=0.0)
    p_iit.add_argument("--special", type=float, default=0.0)
    p_iit.add_argument("--other", type=float, default=0.0)

    p_cit = sub.add_parser("cit", help="Corporate Income Tax")
    p_cit.add_argument("--revenue", type=float, required=True)
    p_cit.add_argument("--profit", type=float, required=True)
    p_cit.add_argument(
        "--entity",
        choices=["general", "hnte", "small_low_profit", "western", "software_key", "non_resident"],
        default="general",
    )
    p_cit.add_argument("--rd", type=float, default=0.0)
    p_cit.add_argument("--entertainment", type=float, default=0.0)
    p_cit.add_argument("--ad", type=float, default=0.0)
    p_cit.add_argument("--ad-cap-rate", type=float, default=0.15)
    p_cit.add_argument("--charity", type=float, default=0.0)
    p_cit.add_argument("--addbacks", type=float, default=0.0)
    p_cit.add_argument("--prior-loss", type=float, default=0.0)

    p_lat = sub.add_parser("lat", help="Land Appreciation Tax")
    p_lat.add_argument("--revenue", type=float, required=True)
    p_lat.add_argument("--deductible", type=float, required=True)

    p_st = sub.add_parser("stamp", help="Stamp Duty + VAT Surtaxes")
    p_st.add_argument("--amount", type=float, default=0.0)
    p_st.add_argument("--instrument", default="sale", choices=sorted(STAMP_RATES))
    p_st.add_argument("--vat-paid", type=float, default=0.0)
    p_st.add_argument("--city", default="urban", choices=["urban", "county", "rural"])
    p_st.add_argument("--half", action="store_true", help="Apply 50% small-taxpayer reduction")

    p_b = sub.add_parser("batch", help="Batch JSON calculation")
    p_b.add_argument("--input", required=True, help="Path to batch JSON file")
    return p


def main() -> int:
    args = build_parser().parse_args()
    if args.cmd == "iit":
        out = calc_iit(
            annual_salary=args.salary,
            annual_labor=args.labor,
            annual_royalty=args.royalty,
            annual_remuneration=args.remuneration,
            social_insurance=args.social,
            special_deductions=args.special,
            other_deductions=args.other,
        )
    elif args.cmd == "cit":
        out = calc_cit(
            revenue=args.revenue,
            accounting_profit=args.profit,
            entity_type=args.entity,
            rd_expense=args.rd,
            entertainment_expense=args.entertainment,
            ad_expense=args.ad,
            ad_cap_rate=args.ad_cap_rate,
            charity_expense=args.charity,
            other_addbacks=args.addbacks,
            prior_loss_carryforward=args.prior_loss,
        )
    elif args.cmd == "lat":
        out = calc_lat(args.revenue, args.deductible)
    elif args.cmd == "stamp":
        out = calc_stamp_and_surtax(
            contract_amount=args.amount,
            instrument=args.instrument,
            vat_paid=args.vat_paid,
            city_tier=args.city,
            small_taxpayer_half=args.half,
        )
    else:
        out = run_batch(args.input)

    print(json.dumps(out, ensure_ascii=False, indent=2))
    return 0


if __name__ == "__main__":
    sys.exit(main())
