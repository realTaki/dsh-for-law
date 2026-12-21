"""标准库 unittest；测试是虚构材料，不作为真实证据。"""
import copy
import importlib.util
import json
import os
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest
from decimal import Decimal

ROOT = Path(__file__).resolve().parents[1]
spec = importlib.util.spec_from_file_location('tax_review', ROOT / 'scripts' / 'review.py')
r = importlib.util.module_from_spec(spec)
spec.loader.exec_module(r)


def f(value):
    return {'status': 'confirmed', 'value': value, 'confirmed_by': 'human',
            'evidence': [{'source': '虚构测试材料', 'locator': '事实表1', 'quote': '测试值：' + str(value)}]}


def case(item=30):
    return {'schema_version': '1.0', 'item_id': item, 'assessment_date': '2026-11-20',
            'facts': {k: f(v) for k, v in {'conduct_date': '2026-11-05', 'conduct_end_date': '2026-11-05', 'decision_date': '2026-11-20',
             'offense_established': True, 'payment_order_issued': True, 'payment_deadline_expired': True,
             'unpaid_after_deadline': True, 'unpaid_amount': '800000', 'total_due': '2000000', 'other_serious': False}.items()}}


def states(result):
    return {x['level']: x['condition_status'] for x in result['candidates']}


def amounts(result, level):
    for c in result['conditional_calculations']:
        if c['level'] == level:
            return c.get('fine')


def load_example(name):
    return r.load_json(ROOT / 'examples' / (name + '.json'))


class DataTests(unittest.TestCase):
    def test_database_complete(self):
        db = r.database()
        self.assertEqual(len(db['items']), 66)
        self.assertEqual(sum(len(x['tiers']) for x in db['items']), 269)
        self.assertEqual(len(db['notes']), 8)

    def test_all_standards_parse(self):
        cov = r.coverage(r.database())
        self.assertEqual(cov['parseable_standard_count'], 269)
        self.assertEqual(cov['structured_fact_items'], [16, 17, 25, 30, 66])
        for i in r.database()['items']:
            for t in i['tiers']:
                p = r.parse_standard(t['standard'])
                for formula in p['formulas']:
                    self.assertNotEqual(formula['kind'], 'manual_review', t['id'])
                    self.assertIn('罚款', formula['matched_text'])
                    if 'min' in formula and formula['min'] is not None:
                        self.assertLessEqual(Decimal(formula['min']), Decimal(formula['max']))

    def test_search_notes_and_supplemental(self):
        db = r.database()
        self.assertTrue(r.search(db, '连续12个月')['note_hits'])
        out = r.search(db, '最低标准')
        self.assertEqual({x['item_id'] for x in out['items']}, {19, 20, 21, 23})

    def test_item_58_not_lost(self):
        self.assertEqual(r.get_item(r.database(), 58)['id'], 58)

    def test_every_tier_has_source(self):
        for item in r.database()['items']:
            for t in item['tiers']:
                self.assertGreaterEqual(t['source']['row_start'], 1)
                self.assertTrue(t['condition'])


class InputTests(unittest.TestCase):
    def test_negative_amount_rejected(self):
        c = case(); c['facts']['unpaid_amount'] = f('-1')
        with self.assertRaises(r.InputError): r.evaluate(c)

    def test_nan_rejected(self):
        with self.assertRaises(r.InputError): r.decimal('NaN')

    def test_exponent_rejected(self):
        with self.assertRaises(r.InputError): r.decimal('1e6')

    def test_float_rejected(self):
        c = case(); c['facts']['unpaid_amount'] = f(0.1)
        with self.assertRaises(r.InputError): r.evaluate(c)

    def test_boolean_amount_rejected(self):
        with self.assertRaises(r.InputError): r.decimal(True)

    def test_false_string_rejected(self):
        c = case(); c['facts']['other_serious'] = f('false')
        with self.assertRaises(r.InputError): r.evaluate(c)

    def test_numeric_boolean_rejected(self):
        c = case(); c['facts']['other_serious'] = f(0)
        with self.assertRaises(r.InputError): r.evaluate(c)

    def test_unknown_not_false(self):
        c = case(); c['facts']['other_serious'] = {'status': 'unknown', 'value': False}
        self.assertEqual(states(r.evaluate(c))['严重'], 'pending_facts')

    def test_disputed_not_used(self):
        c = case(); c['facts']['other_serious'] = {'status': 'disputed', 'value': False}
        self.assertEqual(states(r.evaluate(c))['严重'], 'pending_facts')

    def test_missing_evidence_rejected(self):
        c = case(); c['facts']['unpaid_amount']['evidence'] = []
        with self.assertRaises(r.InputError): r.evaluate(c)

    def test_model_confirmation_rejected(self):
        c = case(); c['facts']['unpaid_amount']['confirmed_by'] = 'model'
        with self.assertRaises(r.InputError): r.evaluate(c)

    def test_proposed_facts_ignored(self):
        c = case(); c['facts'].pop('other_serious'); c['proposed_facts'] = {'other_serious': False}
        out = r.evaluate(c)
        self.assertTrue(out['proposed_facts_ignored'])
        self.assertEqual(states(out)['严重'], 'pending_facts')

    def test_fact_typo_rejected(self):
        c = case(); c['facts']['unpaid_amout'] = f('100')
        with self.assertRaises(r.InputError): r.evaluate(c)

    def test_zero_denominator_rejected(self):
        c = case(); c['facts']['total_due'] = f('0')
        with self.assertRaises(r.InputError): r.evaluate(c)

    def test_unpaid_exceeds_total_rejected(self):
        c = case(); c['facts']['total_due'] = f('200')
        with self.assertRaises(r.InputError): r.evaluate(c)

    def test_conflicting_correction_rejected(self):
        c = case(16); c['facts'].update(corrected_within_order_deadline=f(True), uncorrected_after_order_deadline=f(True))
        with self.assertRaises(r.InputError): r.evaluate(c)

    def test_duplicate_json_keys_rejected(self):
        with tempfile.TemporaryDirectory() as d:
            p = Path(d)/'input.json'; p.write_text('{"a":1,"a":2}')
            with self.assertRaises(r.InputError): r.load_json(p)

    def test_unhashable_enum_values_rejected(self):
        for field in ['subject_type', 'other_serious']:
            c = case(); c['facts'][field] = f([])
            with self.assertRaises(r.InputError): r.evaluate(c)
        c = case(); c['facts']['other_serious']['status'] = []
        with self.assertRaises(r.InputError): r.evaluate(c)

    def test_date_format_strict(self):
        for value in ['2026-2-1', '2026-02-30', True]:
            with self.assertRaises(r.InputError): r.iso(value)

    def test_no_evidence_file_access(self):
        c = case(); c['facts']['unpaid_amount']['evidence'][0]['source'] = '/unreadable/secret-file'
        self.assertFalse(r.evaluate(c)['network_used'])


class VersionTests(unittest.TestCase):
    def test_not_in_force(self):
        c = case(); c['assessment_date'] = '2026-10-13'
        self.assertEqual(r.evaluate(c)['version_gate']['status'], 'not_yet_effective_preview')

    def test_decision_before_effective(self):
        c = case()
        for k in ['conduct_date', 'conduct_end_date', 'decision_date']: c['facts'][k] = f('2026-10-13')
        self.assertEqual(r.evaluate(c)['version_gate']['status'], 'not_applicable_to_decision')

    def test_old_conduct_requires_comparison(self):
        c = case(); c['facts']['conduct_date'] = f('2026-10-31')
        self.assertEqual(r.evaluate(c)['version_gate']['status'], 'prior_rules_comparison_required')

    def test_effective_day_included(self):
        c = case(); c['facts']['conduct_date'] = f('2026-11-01')
        self.assertEqual(r.evaluate(c)['version_gate']['status'], 'candidate_current_version')

    def test_missing_date(self):
        c = case(); c['facts'].pop('conduct_date')
        self.assertEqual(r.evaluate(c)['version_gate']['status'], 'dates_missing')

    def test_never_final_application(self):
        self.assertFalse(r.evaluate(case())['version_gate']['automatic_application_permitted'])


class AmountTests(unittest.TestCase):
    def assert_tier(self, item, unpaid, total, expected):
        c = case(item); c['facts']['unpaid_amount'] = f(unpaid)
        c['facts']['total_due'] = f(total)
        s = states(r.evaluate(c))
        self.assertEqual([k for k,v in s.items() if v == 'confirmed_candidate'], [expected])

    def test_30_under_50(self): self.assert_tier(30, '499999.99', '500000', '一般')
    def test_30_at_50_below30(self): self.assert_tier(30, '500000', '2000000', '一般')
    def test_30_at_30_percent(self): self.assert_tier(30, '600000', '2000000', '较重')
    def test_30_under_500_below30(self): self.assert_tier(30, '4999999.99', '20000000', '一般')
    def test_30_under_500_at30(self): self.assert_tier(30, '3000000', '10000000', '较重')
    def test_30_at_500_below30(self): self.assert_tier(30, '5000000', '20000000', '较重')
    def test_30_at_500_above30(self): self.assert_tier(30, '5000000', '10000000', '严重')
    def test_25_under_50(self): self.assert_tier(25, '499999.99', '500000', '一般')
    def test_25_at_50_no_ratio_gate(self): self.assert_tier(25, '500000', '2000000', '较重')
    def test_25_at_500(self): self.assert_tier(25, '5000000', '10000000', '严重')

    def test_decimal_precision_boundary(self):
        self.assert_tier(30, '600000.000000000000000000000001', '2000000.000000000000000000000010', '一般')

    def test_decimal_precision_boundary_second(self):
        self.assert_tier(30, '500000', '1666666.666666666666666666667', '一般')

    def test_decimal_precision_above(self):
        self.assert_tier(30, '600000.000000000000000000000001', '2000000', '较重')

    def test_other_serious_overlap_not_highest(self):
        c = case(); c['facts']['other_serious'] = f(True)
        out = r.evaluate(c)
        self.assertTrue(out['conflict_review']['multiple_confirmed_candidates'])
        self.assertFalse(out['conflict_review']['automatic_precedence'])

    def test_missing_payment_order(self):
        c = case(); c['facts'].pop('payment_order_issued')
        self.assertEqual(states(r.evaluate(c))['较重'], 'pending_facts')

    def test_payment_order_false_excludes(self):
        c = case(); c['facts']['payment_order_issued'] = f(False)
        self.assertTrue(all(v == 'excluded' for v in states(r.evaluate(c)).values()))

    def test_disputed_payment_order(self):
        c = case(); c['facts']['payment_order_issued'] = {'status':'disputed','value':True}
        self.assertEqual(states(r.evaluate(c))['较重'], 'pending_facts')

    def test_general_social_fixed_one_times(self):
        c = case(); c['facts']['unpaid_amount'] = f('100000.01')
        fine = amounts(r.evaluate(c), '一般')
        self.assertEqual(Decimal(fine['min']), Decimal('100000.01'))
        self.assertEqual(fine['min'], fine['max'])

    def test_can_fine_preserved(self):
        c = case(25)
        out = r.evaluate(c)
        self.assertIn('可以处', out['conditional_calculations'][0]['discretion_note'])

    def test_selected_conflict_rejected(self):
        c = case(); c['facts']['selected_tier'] = f('30-1')
        out = r.calculate(c)
        self.assertIsNone(out['selected_tier_calculation']['fine'])
        self.assertEqual(out['selected_tier_calculation']['status'], 'selected_tier_conflicts_with_confirmed_facts')

    def test_zero_unpaid_rejected(self):
        c = case(); c['facts']['unpaid_amount'] = f('0')
        with self.assertRaises(r.InputError): r.evaluate(c)


class LateFilingTests(unittest.TestCase):
    def test_period_merge_and_unit_cap(self):
        c = load_example('late-filing-cap-and-period-merge')
        out = r.evaluate(c)
        fine = out['selected_tier_calculation']['fine']
        self.assertEqual(fine['min'], '500')
        self.assertEqual(fine['count_detail']['count'], 7)
        self.assertEqual(fine['count_detail']['raw_events'], 14)

    def test_individual_cap(self):
        c = load_example('late-filing-cap-and-period-merge'); c['facts']['subject_type'] = f('个人')
        self.assertEqual(r.evaluate(c)['selected_tier_calculation']['fine']['min'], '200')

    def test_17_independent_same_cap(self):
        c = load_example('late-filing-cap-and-period-merge'); c['item_id'] = 17; c['facts']['selected_tier'] = f('17-2')
        c['facts']['history_events'] = f([{'record_id':'p','date':'2026-04-01','item_id':17}])
        self.assertEqual(r.evaluate(c)['selected_tier_calculation']['fine']['min'], '500')

    def test_missing_history_not_first(self):
        c = load_example('late-filing-cap-and-period-merge'); c['facts'].pop('history_complete'); c['facts']['history_events'] = f([])
        self.assertEqual(states(r.evaluate(c))['轻微'], 'pending_facts')

    def test_previous_year_not_current_year(self):
        c = load_example('late-filing-cap-and-period-merge'); c['facts']['history_events'] = f([{'record_id':'old','date':'2025-12-15','item_id':16}])
        c['facts']['late_filing_events'] = f([{'period_key':'2026-11','tax_type':'增值税'}])
        self.assertEqual(states(r.evaluate(c))['轻微'], 'confirmed_candidate')

    def test_same_day_history_ambiguous(self):
        c = load_example('late-filing-cap-and-period-merge'); c['facts']['history_events'] = f([{'record_id':'same','date':'2026-11-05','item_id':16}])
        self.assertEqual(states(r.evaluate(c))['轻微'], 'pending_facts')

    def test_multiple_periods_not_blanket_first_violation(self):
        c = load_example('late-filing-cap-and-period-merge'); c['facts']['history_events'] = f([])
        self.assertEqual(states(r.evaluate(c))['轻微'], 'pending_facts')

    def test_scope_unconfirmed_blocks_count(self):
        c = load_example('late-filing-cap-and-period-merge'); c['facts']['count_scope_confirmed'] = f(False)
        self.assertIsNone(r.evaluate(c)['selected_tier_calculation']['fine'])

    def test_general_unit_cap(self):
        c = load_example('late-filing-cap-and-period-merge')
        c['facts'].update(corrected_before_discovery=f(False), uncorrected_after_order_deadline=f(True), selected_tier=f('16-3'))
        self.assertEqual(r.evaluate(c)['selected_tier_calculation']['fine']['min'], '1000')


class PlatformTests(unittest.TestCase):
    def p(self): return load_example('platform-rolling-window-and-suspension')

    def test_rolling_not_natural_year(self):
        out = r.evaluate(self.p())
        self.assertEqual(states(out)['严重'], 'confirmed_candidate')
        self.assertEqual(out['calculation_details']['rolling_window']['candidate_count'], 2)

    def test_suspension_separate(self):
        out = r.evaluate(self.p())
        effects = out['selected_tier_calculation']['other_consequences']
        self.assertTrue(any(x['type'] == '停业整顿' and x['conditional'] is False for x in effects))

    def test_same_record_types_count_once(self):
        c = self.p(); c['facts']['platform_events']['value'] = c['facts']['platform_events']['value'][:1]
        self.assertEqual(r.evaluate(c)['calculation_details']['rolling_window']['candidate_count'], 1)
        self.assertEqual(states(r.evaluate(c))['严重'], 'excluded')

    def test_lifetime_not_rolling(self):
        c = self.p(); c['facts']['platform_events'] = f([{'record_id':'old','date':'2020-03-01','types':['瞒报']},{'record_id':'new','date':'2026-11-05','types':['谎报']}])
        out = r.evaluate(c)
        self.assertEqual(states(out)['严重'], 'confirmed_candidate')
        self.assertEqual(out['calculation_details']['lifetime_window']['count'], 2)

    def test_boundary_changes_threshold_pending(self):
        c = self.p(); c['facts']['platform_events']['value'][0]['date'] = '2025-11-05'
        self.assertEqual(states(r.evaluate(c))['严重'], 'pending_facts')

    def test_order_required_even_two_events(self):
        c = self.p(); c['facts']['uncorrected_after_order_deadline'] = f(False)
        self.assertEqual(states(r.evaluate(c))['严重'], 'excluded')

    def test_unknown_other_blocks_general(self):
        c = self.p(); c['facts']['platform_events'] = f([]); c['facts']['platform_other_serious'] = {'status':'unknown'}
        self.assertEqual(states(r.evaluate(c))['一般'], 'pending_facts')

    def test_corrected_harm_no_automatic_fine(self):
        c = self.p(); c['facts']['corrected_within_order_deadline'] = f(True); c['facts']['uncorrected_after_order_deadline'] = f(False)
        out = r.evaluate(c)
        self.assertTrue(all(v == 'excluded' for v in states(out).values()))
        self.assertIn('2025年第22号', out['calculation_details']['platform_legal_coordination']['note'])

    def test_duplicate_records_rejected(self):
        c = self.p(); c['facts']['platform_events']['value'][1]['record_id'] = c['facts']['platform_events']['value'][0]['record_id']
        with self.assertRaises(r.InputError): r.evaluate(c)


class GenericAndCliTests(unittest.TestCase):
    def test_generic_reference_only(self):
        c = case(1)
        self.assertEqual(r.evaluate(c)['coverage'], 'reference_only')

    def test_generic_requires_selection(self):
        with self.assertRaises(r.InputError): r.calculate(case(1))

    def test_generic_multiple_decimal(self):
        c = load_example('human-confirmed-tax-multiple')
        out = r.calculate(c)
        self.assertEqual(Decimal(out['selected_tier_calculation']['fine']['min']), Decimal('61728.39'))
        self.assertEqual(Decimal(out['selected_tier_calculation']['fine']['max']), Decimal('123456.78'))

    def test_upper_bound_not_zero(self):
        db = r.database(); item = r.get_item(db,65); tier = item['tiers'][0]
        c = case(65); c['facts'].update(selected_tier=f(tier['id']), subject_type=f('涉税专业服务机构'), not_punished_under_other_laws=f(True))
        self.assertIsNone(r.calculate(c)['selected_tier_calculation']['fine']['min'])

    def test_item65_prior_punishment_gate(self):
        c = case(65); c['facts'].update(selected_tier=f('65-1'), subject_type=f('涉税专业服务机构'))
        self.assertEqual(r.calculate(c)['selected_tier_calculation']['status'], 'additional_premise_unconfirmed')

    def test_multiple_subjects_separate(self):
        c = case(32); c['facts'].update(selected_tier=f('32-1'))
        out = r.calculate(c)['selected_tier_calculation']
        self.assertEqual(out['status'], 'subject_required')
        self.assertIn('直接责任人员',out['available_subjects'])
        c['facts']['subject_type'] = f('直接责任人员')
        self.assertEqual(r.calculate(c)['selected_tier_calculation']['fine']['min'],'1000')

    def test_no_network_code_imports(self):
        source = (ROOT/'scripts'/'review.py').read_text()
        for word in ['import requests','import urllib','import socket','import http','urlopen(','subprocess.']:
            self.assertNotIn(word,source)

    def test_cli_from_unrelated_unicode_directory(self):
        with tempfile.TemporaryDirectory(prefix='税务 空格 ') as d:
            p = subprocess.run([sys.executable,str(ROOT/'scripts'/'review.py'),'list'],cwd=d,stdout=subprocess.PIPE,stderr=subprocess.PIPE,encoding='utf-8')
            self.assertEqual(p.returncode,0,p.stderr)
            self.assertEqual(json.loads(p.stdout)['count'],66)

    def test_cli_missing_file_json_error_no_network(self):
        p = subprocess.run([sys.executable,str(ROOT/'scripts'/'review.py'),'evaluate','https://example.invalid/case.json'],stdout=subprocess.PIPE,stderr=subprocess.PIPE,encoding='utf-8')
        self.assertEqual(p.returncode,2)
        self.assertFalse(json.loads(p.stdout)['result_generated'])

    def test_all_examples_execute(self):
        for path in (ROOT/'examples').glob('*.json'):
            with self.subTest(path=path.name):
                c = r.load_json(path); r.validate_case(c); out = r.evaluate(c)
                self.assertIn('version_gate',out)


if __name__ == '__main__': unittest.main()
