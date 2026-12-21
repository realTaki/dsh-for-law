#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""全国税务行政处罚裁量基准（2026版）离线检索、条件审查和计算。
仅依赖 Python 3.9+ 标准库；不得把输出作为处罚决定或完整合法性意见。
"""
from __future__ import annotations
import argparse
import calendar
import json
import re
import sys
from datetime import date, datetime, timezone
from decimal import Decimal, InvalidOperation, localcontext
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
EFFECTIVE = date(2026, 11, 1)
FACT_ENGINE_ITEMS = {16, 17, 25, 30, 66}
VERSION = "1.0.0"
D = Decimal
UNKNOWN = None

class InputError(ValueError):
    pass


def iso(value, field="日期"):
    if not isinstance(value, str) or not re.fullmatch(r"\d{4}-\d{2}-\d{2}", value):
        raise InputError(f"{field}必须为YYYY-MM-DD字符串")
    try:
        return date.fromisoformat(value)
    except ValueError:
        raise InputError(f"{field}不是有效日期") from None


def decimal(value, field="金额"):
    # 不接受JSON浮点和布尔，避免二进制浮点及True==1。
    if isinstance(value, bool) or not isinstance(value, (str, int)):
        raise InputError(f"{field}须为十进制字符串或整数，不接受浮点或布尔值")
    text = str(value)
    if not re.fullmatch(r"\d+(?:\.\d+)?", text) or len(text) > 60:
        raise InputError(f"{field}须为非负有限十进制数，长度不超过60；不能用负值、指数或千位逗号")
    out = D(text)
    if not out.is_finite():
        raise InputError(f"{field}必须为有限值")
    return out


def exact_text(value):
    return format(value, "f")


def and3(*values):
    if any(x is False for x in values):
        return False
    return None if any(x is None for x in values) else True


def or3(*values):
    if any(x is True for x in values):
        return True
    return None if any(x is None for x in values) else False


def not3(value):
    return None if value is None else not value


def eq3(value, target):
    return None if value is None else value == target


def compare3(value, operator, right):
    if value is None:
        return None
    return {"lt": lambda: value < right, "ge": lambda: value >= right}[operator]()


def load_json(path):
    try:
        with Path(path).open("r", encoding="utf-8-sig") as f:
            return json.load(f, parse_constant=lambda x: (_ for _ in ()).throw(InputError(f"JSON禁止{x}")),
                             object_pairs_hook=no_duplicate_keys)
    except (OSError, UnicodeError) as e:
        raise InputError(f"无法读取本地文件：{e}") from None
    except json.JSONDecodeError as e:
        raise InputError(f"JSON格式错误：第{e.lineno}行第{e.colno}列") from None


def no_duplicate_keys(pairs):
    result = {}
    for key, value in pairs:
        if key in result:
            raise InputError(f"JSON存在重复键：{key}")
        result[key] = value
    return result


def database():
    data = load_json(ROOT / "data" / "rules.json")
    if not isinstance(data, dict) or len(data.get("items", [])) != 66:
        raise InputError("规则数据不完整：预期66事项，请从完整ZIP重新解压")
    if {x.get("id") for x in data["items"]} != set(range(1, 67)):
        raise InputError("规则数据事项编号不完整或重复")
    return data


def get_item(data, item_id):
    for item in data["items"]:
        if item["id"] == item_id:
            return item
    raise InputError("事项编号须为1至66")

BOOL_FIELDS = {
    "offense_established", "history_complete", "count_scope_confirmed", "harm_minor", "no_harm",
    "corrected_before_discovery", "corrected_within_order_deadline", "uncorrected_after_order_deadline",
    "correction_after_abnormal_over_3_months", "refuses_correction", "other_serious",
    "payment_order_issued", "payment_deadline_expired", "unpaid_after_deadline",
    "platform_rolling_history_complete", "platform_lifetime_history_complete", "platform_window_anchor_confirmed",
    "platform_income_manipulation", "platform_fabrication", "platform_violent_refusal",
    "platform_other_serious", "not_punished_under_other_laws",
    "statutory_no_penalty_reviewed", "leniency_reviewed", "same_act_multiple_fines_reviewed",
}
DATE_FIELDS = {"conduct_date", "conduct_end_date", "decision_date", "discovery_date", "platform_window_anchor", "platform_established_date"}
DECIMAL_FIELDS = {"unpaid_amount", "total_due", "calculation_base"}
STRING_FIELDS = {"selected_tier", "calculation_base_description", "count_scope_description", "legal_review_note"}
LIST_FIELDS = {"late_filing_events", "history_events", "platform_events"}
KNOWN_FIELDS = BOOL_FIELDS | DATE_FIELDS | DECIMAL_FIELDS | STRING_FIELDS | LIST_FIELDS | {"subject_type"}
SUBJECTS = {"个人", "单位", "机构", "人员", "主责任主体", "直接责任人员", "涉税专业服务机构", "涉税服务人员", "税务代理人"}
PLATFORM_TYPES = {"迟报", "漏报", "瞒报", "谎报", "拒绝报送", "其他"}


def validate_evidence(evidence, field):
    if not isinstance(evidence, list) or not evidence:
        raise InputError(f"{field}已确认事实必须提供非空evidence证据列表")
    for i, entry in enumerate(evidence):
        if not isinstance(entry, dict):
            raise InputError(f"{field}.evidence[{i}]必须为对象")
        for key in ("source", "locator", "quote"):
            if not isinstance(entry.get(key), str) or not entry[key].strip():
                raise InputError(f"{field}.evidence[{i}].{key}须为非空字符串")


def validate_events(field, values, item_id):
    if not isinstance(values, list):
        raise InputError(f"{field}须为列表")
    ids = set()
    for i, entry in enumerate(values):
        if not isinstance(entry, dict):
            raise InputError(f"{field}[{i}]须为对象")
        if field == "late_filing_events":
            for key in ("period_key", "tax_type"):
                if not isinstance(entry.get(key), str) or not entry[key].strip():
                    raise InputError(f"{field}[{i}].{key}须为非空字符串")
            if "due_date" in entry:
                iso(entry["due_date"], f"{field}[{i}].due_date")
        else:
            iso(entry.get("date"), f"{field}[{i}].date")
            rid = entry.get("record_id")
            if not isinstance(rid, str) or not rid.strip():
                raise InputError(f"{field}[{i}].record_id须为非空字符串")
            if rid in ids:
                raise InputError(f"{field}有重复record_id：{rid}；须先合并同一违法记录")
            ids.add(rid)
            if field == "history_events":
                if type(entry.get("item_id")) is not int or not 1 <= entry["item_id"] <= 66:
                    raise InputError(f"{field}[{i}].item_id须为1至66整数")
            else:
                if not isinstance(entry.get("types"), list) or not entry["types"] or any(not isinstance(t, str) or t not in PLATFORM_TYPES for t in entry["types"]):
                    raise InputError(f"{field}[{i}].types须为规定行为类型列表")


def validate_case(case):
    if not isinstance(case, dict):
        raise InputError("案件JSON必须为对象")
    if case.get("schema_version") != "1.0":
        raise InputError('schema_version须为"1.0"')
    if type(case.get("item_id")) is not int or not 1 <= case["item_id"] <= 66:
        raise InputError("item_id须为1至66整数")
    if "assessment_date" in case:
        iso(case["assessment_date"], "assessment_date")
    facts = case.get("facts")
    if not isinstance(facts, dict):
        raise InputError("facts须为对象；模型初提事实请放proposed_facts")
    for name, entry in facts.items():
        if name not in KNOWN_FIELDS:
            raise InputError(f"未知事实字段{name}；请核对references/case-schema.md，勿让拼写错误变成缺省")
        if not isinstance(entry, dict) or not isinstance(entry.get("status"), str) or entry.get("status") not in {"confirmed", "unknown", "disputed"}:
            raise InputError(f"{name}须为含status的事实对象：confirmed/unknown/disputed")
        if entry["status"] == "confirmed":
            if entry.get("confirmed_by") != "human":
                raise InputError(f"{name}只能由人工确认：confirmed_by须为human；模型提取放proposed_facts")
            validate_evidence(entry.get("evidence"), name)
            if "value" not in entry:
                raise InputError(f"{name}已确认但没有value")
        # 未知/有争议字段的value从不参与计算；若有值仍校验基本类型，避免掩盖输入错误。
        if "value" not in entry or entry["value"] is None:
            if entry["status"] == "confirmed":
                raise InputError(f"{name}已确认事实不可为null")
            continue
        value = entry["value"]
        if name in BOOL_FIELDS and type(value) is not bool:
            raise InputError(f"{name}须为JSON true/false，字符串真假值无效")
        if name in DATE_FIELDS:
            iso(value, name)
        if name in DECIMAL_FIELDS:
            decimal(value, name)
        if name in STRING_FIELDS and (not isinstance(value, str) or not value.strip()):
            raise InputError(f"{name}须为非空字符串")
        if name == "subject_type" and (not isinstance(value, str) or value not in SUBJECTS):
            raise InputError(f"subject_type须为：{'、'.join(sorted(SUBJECTS))}")
        if name in LIST_FIELDS:
            validate_events(name, value, case["item_id"])
    # 只比较已人工确认的值。
    def val(k):
        f = facts.get(k, {})
        return f.get("value") if f.get("status") == "confirmed" else None
    start, end, decision = val("conduct_date"), val("conduct_end_date"), val("decision_date")
    if start and end and end < start:
        raise InputError("conduct_end_date不可早于conduct_date")
    if start and decision and decision < start:
        raise InputError("决定日期不可早于本案行为开始日期")
    if val("corrected_within_order_deadline") is True and val("uncorrected_after_order_deadline") is True:
        raise InputError("在限期内改正与限期届满未改正事实相冲突；请按本案同一行为核实")
    if val("corrected_before_discovery") is True and val("refuses_correction") is True:
        raise InputError("发现前已改正与拒不改正事实相冲突；请按本案同一行为核实")
    unpaid, total = val("unpaid_amount"), val("total_due")
    if unpaid is not None and total is not None:
        u, t = decimal(unpaid), decimal(total)
        if t <= 0:
            raise InputError("total_due必须大于0")
        if u > t:
            raise InputError("unpaid_amount不得大于同一口径的total_due")
    return True


class Facts:
    def __init__(self, case):
        self.case = case
        self.raw = case["facts"]
        self.missing = {}
        self.used = set()

    def get(self, name, why="用于判断该条件"):
        self.used.add(name)
        entry = self.raw.get(name)
        if not entry or entry.get("status") != "confirmed":
            self.missing[name] = {"field": name, "status": (entry or {}).get("status", "missing"), "reason": why}
            return None
        value = entry["value"]
        if name in DATE_FIELDS:
            return iso(value, name)
        if name in DECIMAL_FIELDS:
            return decimal(value, name)
        return value

    def need(self, field, why):
        self.missing[field] = {"field": field, "status": "needs_confirmation", "reason": why}

    def evidence(self):
        return [{"field": k, "value": self.raw[k]["value"], "evidence": self.raw[k]["evidence"]}
                for k in sorted(self.used) if k in self.raw and self.raw[k].get("status") == "confirmed"]


def version_gate(case, facts):
    today = datetime.now(timezone.utc).date()
    as_of = iso(case.get("assessment_date", today.isoformat()), "assessment_date")
    conduct = facts.get("conduct_date", "核实行为发生时间，不能只看处罚决定日期")
    end = facts.get("conduct_end_date", "明确行为终止日期；一次性行为填与开始日相同，持续/跨期行为需法律判断")
    decision = facts.get("decision_date", "核实已作出或拟作出处罚决定的日期")
    result = {"rules_version": "2026版", "effective_date": EFFECTIVE.isoformat(), "assessment_date": as_of.isoformat(),
              "future_assessment_assumption": as_of > today, "automatic_application_permitted": False,
              "source": "国家税务总局公告2026年第20号第六条；https://fgk.chinatax.gov.cn/zcfgk/c100012/c5252754/content.html"}
    if decision is not None and decision < EFFECTIVE:
        result.update(status="not_applicable_to_decision", message="决定日期早于施行日，本版不能作为当时生效裁量基准；以下仅作文本预览")
    elif as_of < EFFECTIVE:
        result.update(status="not_yet_effective_preview", message="截至评估日尚未施行；所有候选和金额只作未来规则预览，不能直接适用")
    elif conduct is None or end is None or decision is None:
        result.update(status="dates_missing", message="行为/终止/决定日期未确认，不能完成版本适用判断")
    elif conduct < EFFECTIVE:
        result.update(status="prior_rules_comparison_required", message="施行前或跨施行日行为：须核实旧规定及有利例外，并人工比较；本包不含完整旧地方基准，不自动适用新表")
    else:
        result.update(status="candidate_current_version", automatic_application_permitted=False,
                      message="日期上可进入本版候选审查；仍须核实上位法、权限、程序及法定不罚/从轻减轻，程序不作最终决定")
    return result


def source_for_tier(tier):
    return tier.get("source", {})


def tier_result(tier, match, reasons):
    return {"tier_id": tier.get("id"), "level": tier["level"],
            "condition_status": "confirmed_candidate" if match is True else "excluded" if match is False else "pending_facts",
            "condition_original": tier["condition"], "standard_original": tier["standard"],
            "reason": reasons, "source": source_for_tier(tier)}


def late_filing_count(facts):
    events = facts.get("late_filing_events", "逐项提供本次处理的逾期申报事件和同一申报期标识，不按税种数计次")
    scope = facts.get("count_scope_confirmed", "原表仅称累计上限；封顶统计范围须人工核实，不擅自固定为单案或全年")
    description = facts.get("count_scope_description", "说明本次处理范围及期间，避免把全年历史记录直接作为本次计罚次数")
    if scope is not True:
        facts.need("count_scope_confirmed", "适用累计封顶的统计范围尚未获人工确认")
    if events is None or scope is not True or not description:
        return None, None
    if not events:
        raise InputError("late_filing_events不得为空：已确认违法但零次不能据此算罚款")
    periods = sorted({x["period_key"].strip() for x in events})
    return len(periods), {"merged_periods": periods, "raw_events": len(events), "count": len(periods),
                          "scope": description, "note": "同一纳税申报期两个以上税种按一次；不同项16/17不互并；累计封顶依人工确认范围，不预设单案或全年"}


def first_in_year(facts, item_id):
    anchor = facts.get("conduct_date", "自然年首次的判断锚点，须与税管系统同项记录对应")
    complete = facts.get("history_complete", "须核实税务管理系统同一事项的自然年既往完整记录，不能仅凭当事人自述")
    records = facts.get("history_events", "本次行为之前的税管系统违法记录；不包含本次记录，不能只提供处罚文书")
    if complete is not True:
        facts.need("history_complete", "须确认本自然年度截至本案前的税管系统同项记录完整")
    if anchor is None or records is None:
        return None, {"status": "pending", "window": "自然年度"}
    relevant = [r for r in records if r["item_id"] == item_id and iso(r["date"]).year == anchor.year and iso(r["date"]) <= anchor]
    if relevant:
        # 已有同项前次记录足以否定首次，即使完整性未知；同日顺序仍需确认。
        if any(iso(r["date"]) == anchor for r in relevant):
            facts.need("history_events", "存在与本案同日记录，须补充先后顺序并人工确认首次，不能仅靠日期排序")
            return None, {"window": "自然年度", "records": relevant, "same_day_ambiguous": True}
        return False, {"window": "自然年度", "year": anchor.year, "prior_same_item_records": len(relevant)}
    return (True if complete is True else None), {"window": "自然年度", "year": anchor.year, "prior_same_item_records": 0}


def evaluate_late(item, facts):
    basis = facts.get("offense_established", "人工核实事项构成、义务人及逾期义务")
    before = facts.get("corrected_before_discovery", "是否在税务机关发现前主动改正")
    within = facts.get("corrected_within_order_deadline", "是否在责令限期改正期限内改正；须有送达和期限证据")
    overdue = facts.get("uncorrected_after_order_deadline", "是否未在税务机关责令改正期限内改正；未见文书不是否")
    abnormal = facts.get("correction_after_abnormal_over_3_months", "是否在被认定非正常户超过3个月的期间改正；3个月含义须核对日期")
    refusal = facts.get("refuses_correction", "是否拒不改正，依附注4核实，不由沉默推断")
    serious = facts.get("other_serious", "是否有其他严重情节，未知不能视为无")
    minor = facts.get("harm_minor", "危害后果轻微与没有危害后果不同，须有证据")
    first, history = first_in_year(facts, item["id"])
    count, details = late_filing_count(facts)
    if first is True and count != 1:
        first = None
        facts.need("late_filing_events", "多个或未确认申报期不能整体推定自然年首次；须拆分独立行为并结合税管系统记录逐一核实不罚范围")
        history["multi_period_first_violation_review"] = True
    correction = or3(before, within)
    matches = {"轻微": and3(basis, first, minor, correction), "较轻": and3(basis, correction),
               "一般": and3(basis, overdue), "较重": and3(basis, abnormal), "严重": and3(basis, or3(refusal, serious))}
    results = [tier_result(t, matches.get(t["level"]), "条件按三值逻辑核对；重叠候选由人工审查轻微不罚及特别情节优先关系") for t in item["tiers"]]
    return results, {"natural_year_history": history, "late_filing_count": details, "count_value": count}


def payment_premise(facts):
    return and3(facts.get("offense_established", "核实义务人、欠缴行为及所适用事项"),
                facts.get("payment_order_issued", "须有依法责令限期缴纳及送达材料"),
                facts.get("payment_deadline_expired", "核实责令缴纳期限已届满"),
                facts.get("unpaid_after_deadline", "核实限期届满仍未缴纳；仅欠缴不足以直接进入罚款"))


def evaluate_unpaid(item, facts):
    premise = payment_premise(facts)
    amount = facts.get("unpaid_amount", "本事项不缴或少缴的税/费金额，应与计罚基数及期间一致")
    if amount is not None and amount == 0:
        raise InputError("欠缴事项的unpaid_amount须大于0；零额不构成本程序的欠缴罚款输入")
    serious = facts.get("other_serious", "其他严重情节可能改变档次，不能默认false")
    low = compare3(amount, "lt", D("500000"))
    medium = and3(compare3(amount, "ge", D("500000")), compare3(amount, "lt", D("5000000")))
    high = compare3(amount, "ge", D("5000000"))
    detail = {"payment_premise": premise, "unpaid_amount": exact_text(amount) if amount is not None else None}
    if item["id"] == 25:
        matches = {"一般": and3(premise, low), "较重": and3(premise, medium), "严重": and3(premise, or3(high, serious))}
    else:
        # 50万元以下不需要比例即能判断金额条件；其他情况须同口径分母。
        total = facts.get("total_due", "比例分母必须是与欠费同主体、同期间、同险种口径的应缴社保费，非已缴额或工资")
        if total is not None and total <= 0:
            raise InputError("total_due必须大于0")
        if amount is not None and total is not None and amount > total:
            raise InputError("欠费额不能大于同口径应缴额")
        with localcontext() as ctx:
            ctx.prec = 160
            less30 = None if amount is None or total is None else amount * 100 < total * 30
        atleast30 = not3(less30)
        detail["ratio_comparison"] = None if less30 is None else ("不满30%" if less30 else "30%以上（含30%）")
        detail["ratio_formula"] = "欠缴额×100 与 同口径应缴额×30 精确比较；不先四舍五入百分比"
        detail["total_due"] = exact_text(total) if total is not None else None
        matches = {"一般": and3(premise, or3(low, and3(medium, less30))),
                   "较重": and3(premise, or3(and3(medium, atleast30), and3(high, less30))),
                   "严重": and3(premise, or3(and3(high, atleast30), serious))}
    results = [tier_result(t, matches.get(t["level"]), "欠缴限期前提与金额/比例条件分别核实；其他严重情节与金额档可能重叠，禁止自动取最高档") for t in item["tiers"]]
    return results, detail


def minus_months(day, months):
    ym = day.year * 12 + day.month - 1 - months
    year, month0 = divmod(ym, 12)
    month = month0 + 1
    return date(year, month, min(day.day, calendar.monthrange(year, month)[1]))


def platform_history(facts):
    records = facts.get("platform_events", "税管系统同项违法记录，含本案；一个record_id只计一次，不按报表/店铺数累加")
    anchor = facts.get("platform_window_anchor", "连续12个月统计的截止锚点日期，须人工确认法律口径")
    anchor_ok = facts.get("platform_window_anchor_confirmed", "人工确认窗口锚点，程序不擅自认定发现日/决定日")
    rolling_complete = facts.get("platform_rolling_history_complete", "确认连续12个月同项违法记录已完整取得")
    life_complete = facts.get("platform_lifetime_history_complete", "确认平台存续期间瞒报/谎报记录已完整取得")
    established = facts.get("platform_established_date", "平台存续起点，不能把自然年当存续期")
    if anchor_ok is not True:
        facts.need("platform_window_anchor_confirmed", "必须由人工确认连续12个月的窗口截止锚点")
    if anchor is None or records is None or anchor_ok is not True:
        return None, None, {"status": "pending", "note": "连续12个月与存续期间必须分别计算"}
    start = minus_months(anchor, 12)
    roll = [r for r in records if start <= iso(r["date"]) <= anchor and set(r["types"]) & {"迟报", "漏报"}]
    interior = [r for r in roll if iso(r["date"]) > start]
    boundary = [r["record_id"] for r in roll if iso(r["date"]) == start]
    # 文本未细化跨月起算时刻。端点记录会改变2次阈值时，保守交回人工。
    if len(interior) >= 2:
        rolling_hit = True
    elif boundary and len(roll) >= 2:
        rolling_hit = None
        facts.need("platform_events", "恰好12个月起算边界记录改变两次阈值，须人工核定时间窗口")
    elif rolling_complete is True:
        rolling_hit = False
    else:
        rolling_hit = None
        facts.need("platform_rolling_history_complete", "不足两条且记录不完整，不能认定未达到严重条件")
    lifetime = None
    life_hit = None
    if established is not None:
        if established > anchor:
            raise InputError("平台存续起点晚于统计锚点")
        lifetime = [r for r in records if established <= iso(r["date"]) <= anchor and set(r["types"]) & {"瞒报", "谎报"}]
        life_hit = True if len(lifetime) >= 2 else False if life_complete is True else None
    if life_hit is None:
        facts.need("platform_lifetime_history_complete", "存续起点及完整记录未确认，不能把存续期累计不足两次当事实")
    return rolling_hit, life_hit, {"rolling_window": {"start": start.isoformat(), "end": anchor.isoformat(), "candidate_count": len(roll), "interior_count": len(interior), "boundary_record_ids": boundary},
                                 "lifetime_window": {"start": established.isoformat() if established else None, "end": anchor.isoformat(), "count": len(lifetime) if lifetime is not None else None},
                                 "counting_note": "同一record_id的迟报/漏报或瞒报/谎报只计一次；平台同项记录须经人工确认"}


def evaluate_platform(item, facts):
    basis = facts.get("offense_established", "核实平台企业及第十条报送违法行为，不能把一般信息缺失直接定性")
    before = facts.get("corrected_before_discovery", "是否发现前主动改正")
    within = facts.get("corrected_within_order_deadline", "是否在责令改正期限内改正")
    overdue = facts.get("uncorrected_after_order_deadline", "严重档也必须经责令限期改正仍不改正；次数本身不足")
    no_harm = facts.get("no_harm", "没有造成危害后果须确有证据，不能从文书未写推定")
    rolling, lifetime, detail = platform_history(facts)
    forms = [facts.get(name, reason) for name, reason in [
        ("platform_income_manipulation", "第66项严重（三）批量登记/改标识等违规引导或帮助转换、分拆收入，并导致报送失真，完整条件需人工确认"),
        ("platform_fabrication", "第66项严重（四）伪造/篡改或协助，并导致报送失真，完整条件需人工确认"),
        ("platform_violent_refusal", "第66项严重（五）以暴力、威胁、公开抵制等方式拒不报送"),
        ("platform_other_serious", "第66项严重（六）其他第十条严重情形，未知不等于无")]]
    severe_ground = or3(rolling, lifetime, *forms)
    matches = {"轻微": and3(basis, or3(before, within), no_harm),
               "一般": and3(basis, overdue, not3(severe_ground)), "严重": and3(basis, overdue, severe_ground)}
    detail["severe_ground"] = severe_ground
    detail["platform_legal_coordination"] = {"note": "2025年第22号第一条对责令期限内改正规定不予处罚，未附危害后果条件；若与本表轻微条件衔接存在问题，须人工核对法源，不自动升级罚款。停业整顿按第三条由主管税务机关按许可证审批层级层报省级以上税务机关实施。", "source": "https://fgk.chinatax.gov.cn/zcfgk/c100012/c5243496/content.html"}
    return [tier_result(t, matches.get(t["level"]), "连续12个月、存续期分别核算；严重情形还须责令限期改正仍不改正；严重档含停业整顿") for t in item["tiers"]], detail

# 金额解析只读取已人工选定阶次的“具体标准”，不从法律条文/条件猜罚额。
NUM = r"(\d+(?:\.\d+)?)(万?)元"
RANGE_RE = re.compile(NUM + r"以上" + NUM + r"以下(?:的)?罚款")
FIXED_RE = re.compile(NUM + r"(?:的)?罚款")
UPPER_RE = re.compile(NUM + r"以下(?:的)?罚款")
FACTOR_RANGE_RE = re.compile(r"(\d+(?:\.\d+)?)(%|倍)以上(\d+(?:\.\d+)?)(%|倍)以下(?:的)?罚款")
FACTOR_FIXED_RE = re.compile(r"(\d+(?:\.\d+)?)(%|倍)(?:的)?罚款")
PER_RE = re.compile(r"每次" + NUM + r"(?:的)?罚款，累计罚款金额不超过" + NUM)
ACTOR_RE = re.compile(r"对(个人|单位|机构|人员|直接负责的主管人员和其他直接责任人员|负有直接责任的涉税服务人员|涉税专业服务机构|涉税服务人员|税务代理人)处")
ACTOR_MAP = {"直接负责的主管人员和其他直接责任人员": "直接责任人员", "负有直接责任的涉税服务人员": "涉税服务人员"}


def amount_token(n, wan):
    return D(n) * (10000 if wan else 1)


def factor_token(n, unit):
    return D(n) / 100 if unit == "%" else D(n)


def formula_for_segment(segment):
    m = PER_RE.search(segment)
    if m:
        return {"kind": "per_event_capped", "rate": exact_text(amount_token(m[1], m[2])), "cap": exact_text(amount_token(m[3], m[4])), "matched_text": m[0]}
    m = FACTOR_RANGE_RE.search(segment)
    if m:
        return {"kind": "base_multiple", "min_factor": exact_text(factor_token(m[1], m[2])), "max_factor": exact_text(factor_token(m[3], m[4])), "matched_text": m[0]}
    m = FACTOR_FIXED_RE.search(segment)
    if m:
        v = exact_text(factor_token(m[1], m[2]))
        return {"kind": "base_multiple", "min_factor": v, "max_factor": v, "matched_text": m[0]}
    m = RANGE_RE.search(segment)
    if m:
        return {"kind": "fixed_range", "min": exact_text(amount_token(m[1], m[2])), "max": exact_text(amount_token(m[3], m[4])), "matched_text": m[0]}
    m = UPPER_RE.search(segment)
    if m:
        return {"kind": "upper_only", "min": None, "max": exact_text(amount_token(m[1], m[2])), "matched_text": m[0]}
    m = FIXED_RE.search(segment)
    if m:
        v = exact_text(amount_token(m[1], m[2]))
        return {"kind": "fixed", "min": v, "max": v, "matched_text": m[0]}
    return {"kind": "manual_review", "reason": "未匹配经过限定的定额/倍数/按次封顶语法，原文保留并交人工"}


def parse_standard(standard):
    if standard.strip() == "不予行政处罚。":
        return {"kind": "no_penalty", "formulas": [], "other_consequences": []}
    actors = list(ACTOR_RE.finditer(standard))
    formulas = []
    if actors:
        # 第31项等先列企业罚款，再另列主管人员，不能把两个罚款相加。
        prefix = standard[:actors[0].start()]
        if "罚款" in prefix:
            f = formula_for_segment(prefix)
            f.update(subject="主责任主体", segment=prefix)
            formulas.append(f)
        for i, actor in enumerate(actors):
            segment = standard[actor.start():actors[i+1].start() if i+1 < len(actors) else len(standard)]
            f = formula_for_segment(segment)
            f.update(subject=ACTOR_MAP.get(actor[1], actor[1]), segment=segment)
            formulas.append(f)
    else:
        f = formula_for_segment(standard)
        f.update(subject="通用主体", segment=standard)
        formulas.append(f)
    consequences = []
    if "停业整顿" in standard:
        consequences.append({"type": "停业整顿", "text": "责令停业整顿", "conditional": False})
    if "没收" in standard:
        consequences.append({"type": "没收", "text": standard, "conditional": "有违法所得的" in standard, "note": "没收的对象、数额及条件另行核实，不计入罚款区间"})
    if "销毁" in standard:
        consequences.append({"type": "销毁", "text": standard, "conditional": False})
    supported = all(x["kind"] != "manual_review" for x in formulas)
    return {"kind": "calculation_available" if supported else "manual_review", "formulas": formulas,
            "other_consequences": consequences, "discretionary_can": "可以处" in standard,
            "additional_premise": "未按照相关法律法规被处罚" if "未按照相关法律法规被处罚" in standard else None}


def choose_tier(item, selected):
    tiers = [t for t in item["tiers"] if t.get("id") == selected or t["level"] == selected]
    if len(tiers) != 1:
        raise InputError(f"selected_tier须唯一对应本事项阶次id或名称；收到{selected}")
    return tiers[0]


def calculate_tier(item, tier, facts, conditional=False):
    parsed = parse_standard(tier["standard"])
    out = {"tier_id": tier.get("id"), "level": tier["level"], "mode": "conditional_candidate" if conditional else "human_confirmed_tier",
           "standard_original": tier["standard"], "source": source_for_tier(tier), "other_consequences": parsed["other_consequences"],
           "final_amount_decided": False, "automatic_tier_selection": False}
    if parsed["kind"] == "no_penalty":
        out.update(status="no_administrative_penalty_candidate", fine=None, note="仅该阶次不予处罚；不是认定本案已满足全部法定不罚条件")
        return out
    if parsed["kind"] == "manual_review":
        out.update(status="manual_calculation_required", parsed_standard=parsed)
        return out
    if parsed["additional_premise"]:
        prerequisite = facts.get("not_punished_under_other_laws", "该标准以未按相关法律法规被处罚为前提，应先核实")
        if prerequisite is not True:
            out.update(status="additional_premise_unconfirmed", fine=None, note=parsed["additional_premise"])
            return out
    formulas = parsed["formulas"]
    if len(formulas) > 1:
        actor = facts.get("subject_type", "标准区分多个被处罚主体，须明确本次计算对象；不得相加")
        matches = [x for x in formulas if x["subject"] == actor]
        if not matches:
            out.update(status="subject_required", available_subjects=[x["subject"] for x in formulas], fine=None)
            return out
        formula = matches[0]
    else:
        formula = formulas[0]
        if formula["subject"] != "通用主体":
            actor = facts.get("subject_type", "核实该标准特别指定的被处罚主体")
            if actor != formula["subject"]:
                out.update(status="subject_required", available_subjects=[formula["subject"]], fine=None)
                return out
    kind = formula["kind"]
    out["formula"] = formula
    fine = {"currency": "CNY", "unit": "元", "min_inclusive": True, "max_inclusive": True, "rounding": "保留十进制精确结果，未四舍五入；如涉及分以下金额须人工核实货币处理口径"}
    if kind in {"fixed", "fixed_range", "upper_only"}:
        fine.update(min=formula["min"], max=formula["max"])
        if kind == "upper_only":
            fine["min_inclusive"] = None
            fine["lower_bound_note"] = "标准仅规定上限；不擅自补为0元或推导不罚"
    elif kind == "per_event_capped":
        count, detail = late_filing_count(facts)
        if count is None:
            out.update(status="missing_count_facts", fine=None)
            return out
        value = min(D(formula["rate"]) * count, D(formula["cap"]))
        fine.update(min=exact_text(value), max=exact_text(value), calculation=f"min({formula['rate']} × {count}, {formula['cap']})", count_detail=detail)
    elif kind == "base_multiple":
        if item["id"] in {25, 30}:
            base = facts.get("unpaid_amount", "与本事项税/费欠缴口径一致的计罚基数")
            base_description = "本事项不缴或少缴税款" if item["id"] == 25 else "本事项不缴或少缴社会保险费"
        else:
            base = facts.get("calculation_base", "计罚基数必须与标准原文一致，不能把收入、发票金额、税款混用")
            base_description = facts.get("calculation_base_description", "人工说明基数对象、期间及依据；确认其与所选阶次原文相同")
        if base is None or not base_description:
            out.update(status="missing_calculation_base", fine=None)
            return out
        if base <= 0:
            raise InputError("倍数罚款的计罚基数须大于0；零额应先核实事项是否成立")
        with localcontext() as ctx:
            ctx.prec = 160
            fine.update(min=exact_text(base * D(formula["min_factor"])), max=exact_text(base * D(formula["max_factor"])))
        fine.update(base=exact_text(base), base_description=base_description, calculation=f"{exact_text(base)} × [{formula['min_factor']}, {formula['max_factor']}]")
    else:
        out.update(status="manual_calculation_required", fine=None)
        return out
    out.update(status="conditional_range" if conditional else "calculated_for_confirmed_tier", fine=fine,
               discretion_note="标准写明‘可以处’，是否罚及幅度须依法说明理由，区间不是必罚最低额" if parsed["discretionary_can"] else "仅计算所选阶次标准；不得由区间直接推断处罚决定整体合法")
    return out


def other_liabilities(item):
    base = [{"type": "罚款", "note": "本程序展示的金额仅为罚款，不与补缴、滞纳金、没收或停业后果合计"}]
    if item["id"] == 25:
        base += [{"type": "补缴/追缴税款", "note": "须另核对征管法第四十条等前提和程序，未在本程序合计"},
                 {"type": "滞纳金", "note": "依相应法条及起止日期另行审查；不由欠税金额自动推算"}]
    if item["id"] == 30:
        base += [{"type": "补缴社会保险费", "note": "本金单独处理"},
                 {"type": "滞纳金", "note": "社会保险法第八十六条规定自欠缴之日起按日万分之五；分段欠费、起止日及实际缴纳需另审，本程序不自动合计"}]
    return base


def base_result(case, item, facts):
    preliminary = {name: facts.get(name, why) for name, why in [
        ("statutory_no_penalty_reviewed", "先审法定不予处罚，不以进入裁量表代替此审查"),
        ("leniency_reviewed", "先审应当/可以从轻、减轻及所需程序"),
        ("same_act_multiple_fines_reviewed", "先审同一行为不得重复罚款与规范竞合")]}
    return {"preliminary_legal_review": preliminary,"engine_version": VERSION, "item_id": item["id"], "title": item["title"], "category": item["category"],
            "version_gate": version_gate(case, facts), "legal_basis_original": item["legal_basis"],
            "source": item.get("source", {}), "supplementary_rules": item.get("supplementary_rules", []),
            "non_fine_and_separate_liabilities": other_liabilities(item),
            "mandatory_human_review": ["先核实法定不予处罚、从轻/减轻及不重复罚款，不能跳过后直接套表", "核实上位法、行政主体权限、送达、期限、追责时效、程序和证据", "基准不得单独作为处罚依据，需同时引用对应法律法规规章", "多个候选不自动取最高档，不同事项不自动累计罚款", "结果仅为裁量专项辅助审查，不决定最终处罚金额或整份决定合法性"],
            "proposed_facts_ignored": bool(case.get("proposed_facts")), "network_used": False}


def finish(result, facts):
    result["missing_facts"] = list(facts.missing.values())
    result["confirmed_facts_and_evidence"] = facts.evidence()
    result["unused_fact_fields"] = sorted(set(facts.raw) - facts.used)
    result["conclusion"] = "以原文、条件分支和已确认事实供人工复核；任何预览/候选金额均非最终处罚决定"
    return result


def evaluate(case, data=None):
    validate_case(case)
    data = data or database()
    item = get_item(data, case["item_id"])
    facts = Facts(case)
    result = base_result(case, item, facts)
    selected = facts.get("selected_tier", "可选：人工确认适用阶次后才生成human_confirmed_tier计算；不填时仅展示候选")
    # 选档不是评估必需，单列而不把可选字段算作缺失。
    if selected is None:
        facts.missing.pop("selected_tier", None)
    if item["id"] in {16, 17}:
        candidates, detail = evaluate_late(item, facts)
    elif item["id"] in {25, 30}:
        candidates, detail = evaluate_unpaid(item, facts)
    elif item["id"] == 66:
        candidates, detail = evaluate_platform(item, facts)
    else:
        result.update(coverage="reference_only", coverage_note="本事项无自动事实归类；全量原文可检索，人工确认阶次后可调用calculate进行限定计量", tiers=item["tiers"])
        if selected is not None:
            result["selected_tier_calculation"] = calculate_tier(item, choose_tier(item, selected), facts)
            result["coverage"] = "human_confirmed_tier"
        return finish(result, facts)
    result.update(coverage="structured_candidate_review", candidates=candidates, calculation_details=detail)
    actual = [c for c in candidates if c["condition_status"] == "confirmed_candidate"]
    unresolved = [c for c in candidates if c["condition_status"] == "pending_facts"]
    result["conflict_review"] = {"multiple_confirmed_candidates": len(actual) > 1, "candidate_tiers": [c["level"] for c in actual],
                                "unresolved_tiers": [c["level"] for c in unresolved], "automatic_precedence": False}
    result["conditional_calculations"] = [calculate_tier(item, t, facts, conditional=True) for t, c in zip(item["tiers"], candidates) if c["condition_status"] != "excluded"]
    if selected is not None:
        tier = choose_tier(item, selected)
        chosen = next(c for c in candidates if c["tier_id"] == tier["id"])
        if chosen["condition_status"] == "excluded":
            result["selected_tier_calculation"] = {"status": "selected_tier_conflicts_with_confirmed_facts", "fine": None, "tier_id": tier["id"], "note": "人工选档与已确认条件冲突，停止该档计罚，不自动换档"}
        else:
            result["selected_tier_calculation"] = calculate_tier(item, tier, facts)
            if chosen["condition_status"] == "pending_facts" or unresolved or len(actual) > 1:
                result["selected_tier_calculation"]["qualification"] = "人工确认所选档的算术结果；缺事实/其他候选尚未消除，不能据此确定法律适用"
    return finish(result, facts)


def calculate(case, data=None):
    validate_case(case)
    data = data or database()
    item = get_item(data, case["item_id"])
    # 重点事项仍运行条件核对，不能借calculate绕过前置条件和冲突。
    if item["id"] in FACT_ENGINE_ITEMS:
        selected = case["facts"].get("selected_tier", {})
        if selected.get("status") != "confirmed":
            raise InputError("calculate要求有证据的人工selected_tier；未选档请使用evaluate")
        result = evaluate(case, data)
        result["command_mode"] = "human_confirmed_tier_calculation_with_condition_checks"
        return result
    facts = Facts(case)
    result = base_result(case, item, facts)
    selected = facts.get("selected_tier", "必须由人工确认具体适用阶次")
    if selected is None:
        raise InputError("calculate要求有证据的人工selected_tier；未选档请使用evaluate/show")
    result.update(coverage="human_confirmed_tier", coverage_note="只核算人工确认阶次的标准，未验证该事项事实构成及选档正确性",
                  selected_tier_calculation=calculate_tier(item, choose_tier(item, selected), facts))
    return finish(result, facts)


def coverage(data):
    rows = []
    count_supported = 0
    tier_count = 0
    for item in data["items"]:
        parsed = [parse_standard(t["standard"]) for t in item["tiers"]]
        count_supported += sum(p["kind"] != "manual_review" for p in parsed)
        tier_count += len(parsed)
        rows.append({"item_id": item["id"], "title": item["title"], "reference": "完整原文与行号",
                     "fact_reasoning": "structured_candidate_review" if item["id"] in FACT_ENGINE_ITEMS else "reference_only",
                     "tier_calculation": "human_confirmed_tier", "tiers": len(parsed),
                     "parseable_tiers": sum(p["kind"] != "manual_review" for p in parsed),
                     "note": "计算支持不代表自动选档、完整法审或最终幅度决定"})
    return {"item_count": len(rows), "tier_count": tier_count, "structured_fact_items": sorted(FACT_ENGINE_ITEMS),
            "parseable_standard_count": count_supported, "items": rows,
            "limits": ["所有计量须人工确认阶次、主体、基数与日期", "参考库66事项完整不等于66事项自动事实归类", "未匹配标准停止计算并保留原文", "其他严重情节、竞合、时效、减轻及听证等由人工审查"]}


def search(data, query):
    q = query.casefold()
    matches = []
    for item in data["items"]:
        fields = {"title": item["title"], "category": item["category"], "legal_basis": item["legal_basis"]}
        hits = [{"field": field, "text": val, "source": item.get("source", {})} for field, val in fields.items() if q in val.casefold()]
        for tier in item["tiers"]:
            for field in ("level", "condition", "standard"):
                if q in tier[field].casefold():
                    hits.append({"field": field, "tier_id": tier.get("id"), "text": tier[field], "source": tier.get("source", {})})
        for sup in item.get("supplementary_rules", []):
            if q in sup["text"].casefold():
                hits.append({"field": "supplementary_rules", "text": sup["text"], "source": sup.get("source", {})})
        if hits:
            matches.append({"item_id": item["id"], "title": item["title"], "hits": hits})
    notes = data.get("notes", [])
    note_hits = [n for n in notes if q in (n.get("text", "") if isinstance(n, dict) else str(n)).casefold()] if isinstance(notes, list) else ([notes] if q in str(notes).casefold() else [])
    return {"query": query, "matched_items": len(matches), "items": matches, "note_hits": note_hits}


def main(argv=None):
    # Windows控制台/重定向输出均明确UTF-8，不能依赖本机ANSI代码页。
    for stream in (sys.stdout, sys.stderr):
        if hasattr(stream, "reconfigure"):
            stream.reconfigure(encoding="utf-8")
    parser = argparse.ArgumentParser(description="税务处罚裁量基准离线辅助审查（输出中文JSON）")
    subs = parser.add_subparsers(dest="command", required=True)
    subs.add_parser("list", help="列出全部66事项")
    p = subs.add_parser("search", help="全文搜索事项、法律依据、条件、标准及附注")
    p.add_argument("query")
    p = subs.add_parser("show", help="显示完整事项原文")
    p.add_argument("id", type=int)
    for command in ("evaluate", "calculate", "validate"):
        p = subs.add_parser(command, help={"evaluate": "按证据事实输出候选/缺事实", "calculate": "计算人工确认阶次", "validate": "校验案件JSON"}[command])
        p.add_argument("case_file", help="本地案件JSON文件路径")
    subs.add_parser("coverage", help="支持矩阵与边界")
    args = parser.parse_args(argv)
    try:
        if args.command == "validate":
            case = load_json(args.case_file)
            validate_case(case)
            result = {"valid": True, "message": "输入结构通过；这不表示事实真实、证据充分或法律适用成立", "item_id": case["item_id"]}
        else:
            data = database()
            if args.command == "list":
                result = {"count": 66, "items": [{"id": x["id"], "category": x["category"], "title": x["title"]} for x in data["items"]]}
            elif args.command == "show":
                result = {"item": get_item(data, args.id), "notes": data.get("notes", []), "metadata": data.get("metadata", {})}
            elif args.command == "search":
                if not args.query.strip():
                    raise InputError("搜索词不能为空")
                result = search(data, args.query)
            elif args.command == "coverage":
                result = coverage(data)
            elif args.command == "evaluate":
                result = evaluate(load_json(args.case_file), data)
            else:
                result = calculate(load_json(args.case_file), data)
        print(json.dumps(result, ensure_ascii=False, indent=2))
        return 0
    except (InputError, InvalidOperation) as e:
        print(json.dumps({"error": "输入或规则数据错误", "message": str(e), "result_generated": False}, ensure_ascii=False, indent=2))
        return 2


if __name__ == "__main__":
    sys.exit(main())
