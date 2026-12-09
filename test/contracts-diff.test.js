import assert from 'node:assert/strict';
import test from 'node:test';
import { compareBlocks } from '../plugins/contracts/diff.js';

const blocks = (side, ...texts) => texts.map((text, i) => ({ location: `${side}:${i + 1}`, text }));
const types = changes => changes.map(change => change.type);

test('ignores identical extracted content, new locations and line-ending differences', () => {
  assert.deepEqual(compareBlocks([], []), []);
  assert.deepEqual(compareBlocks(
    blocks('A', 'First line\r\nSecond line', 'Signature', 'Signature'),
    blocks('B', 'First line\nSecond line', 'Signature', 'Signature'),
  ), []);
});

test('detects additions and deletions without reporting shifted exact paragraphs as moves', () => {
  const a = blocks('A', 'Opening', 'Payment', 'Retired appendix', 'End');
  const b = blocks('B', 'New introduction', 'Opening', 'Payment', 'End');
  assert.deepEqual(compareBlocks(a, b), [
    { id: 'D-01', type: 'deleted', before: a[2] },
    { id: 'D-02', type: 'added', after: b[0] },
  ]);
});

test('reports an exact displaced block when a lengthier ordered backbone remains', () => {
  const a = blocks('A', 'Payment', 'Notices', 'Delivery', 'Conclusion');
  const b = blocks('B', 'Notices', 'Delivery', 'Payment', 'Conclusion');
  assert.deepEqual(compareBlocks(a, b), [
    { id: 'D-01', type: 'moved', before: a[0], after: b[2] },
  ]);
});

test('does not decide which block moved in a tied swap', () => {
  const a = blocks('A', 'Opening', 'Payment', 'Delivery', 'End');
  const b = blocks('B', 'Opening', 'Delivery', 'Payment', 'End');
  assert.deepEqual(compareBlocks(a, b), [
    { id: 'D-01', type: 'deleted', before: a[1] },
    { id: 'D-02', type: 'deleted', before: a[2] },
    { id: 'D-03', type: 'added', after: b[1] },
    { id: 'D-04', type: 'added', after: b[2] },
  ]);
});

test('finds distinctly marked Chinese, English and list renumbering with unchanged bodies', () => {
  const a = blocks('A', '前言', '第一条 约定于交货后付款。', 'Section 2.3: The notice must be in writing.', '5. Delivery requires signature.', '签章');
  const b = blocks('B', '前言', '第二条 约定于交货后付款。', 'Section 3.3: The notice must be in writing.', '6. Delivery requires signature.', '签章');
  assert.deepEqual(compareBlocks(a, b), [1, 2, 3].map(i => ({
    id: `D-0${i}`, type: 'renumbered', before: a[i], after: b[i],
  })));
});

test('does not classify changed amounts, dates, references, bodies or numeral width as renumbering', () => {
  for (const [before, after] of [
    ['1.25 million USD is payable.', '1.75 million USD is payable.'],
    ['2026.12.09 is the deadline.', '2026.12.10 is the deadline.'],
    ['Section 2 governs indemnification.', 'Section 3 governs indemnification.'],
    ['第2条约定了赔偿义务和期限。', '第3条约定了赔偿义务和期限。'],
    ['第１条 The obligation is limited.', '第1条 The obligation is limited.'],
  ]) {
    assert.deepEqual(types(compareBlocks(blocks('A', before), blocks('B', after))), ['modified'], before);
  }
  const a = blocks('A', '1. Payment will occur within 30 days.');
  const b = blocks('B', '2. Payment will occur within 60 days.');
  assert.deepEqual(compareBlocks(a, b), [
    { id: 'D-01', type: 'deleted', before: a[0] },
    { id: 'D-02', type: 'added', after: b[0] },
  ]);
});

test('does not pair similar but ambiguous repeated or crossed clauses as renumbered', () => {
  for (const [before, after] of [
    [['1. Promptly give notice.', '2. Promptly give notice.'], ['3. Promptly give notice.', '4. Promptly give notice.']],
    [['1. Promptly give notice.', '2. Payment follows inspection.'], ['3. Payment follows inspection.', '4. Promptly give notice.']],
  ]) {
    assert.deepEqual(types(compareBlocks(blocks('A', ...before), blocks('B', ...after))),
      ['deleted', 'deleted', 'added', 'added']);
  }
});

test('retains exact excerpts, including meaningful numbers, units, spacing and punctuation', () => {
  const a = blocks('A', 'Intro', '付款金额为人民币 100 元。\r\n以发票为准。', 'End');
  const b = blocks('B', 'Intro', '付款金额为人民币 200 元。\n以发票为准。', 'End');
  for (const [before, after] of [
    ['Pay USD 100.00 upon receipt.', 'Pay EUR 100.00 upon receipt.'],
    ['The tenant may transfer title.', 'The tenant may not transfer title.'],
    ['Payment requires prior approval.', 'Payment requires prior approval!'],
    ['Delivery is due by 12 pm.', 'Delivery is due by 12  pm.'],
    ['References: Article 2 and its annex.', 'References: Article 3 and its annex.'],
  ]) {
    assert.deepEqual(types(compareBlocks(blocks('A', before), blocks('B', after))), ['modified']);
  }
  assert.deepEqual(compareBlocks(a, b), [{ id: 'D-01', type: 'modified', before: a[1], after: b[1] }]);
});

test('does not infer identity from locations or force split/merge or multiple replacements', () => {
  for (const [before, after] of [
    [['100.00'], ['200.00']],
    [['Insurance remains in effect.'], ['Tenant shall repaint the premises.']],
    [['The goods shall be delivered. Prices are fixed.'], ['The goods shall be delivered.', 'Prices are fixed.']],
    [['The goods shall be delivered.', 'Prices are fixed.'], ['The goods shall be delivered. Prices are fixed.']],
    [['Goods ship within 10 days.', 'Prices stay fixed for 30 days.'], ['Goods ship within 12 days.', 'Prices stay fixed for 60 days.']],
  ]) {
    assert.deepEqual(types(compareBlocks(blocks('same', ...before), blocks('same', ...after))),
      [...before.map(() => 'deleted'), ...after.map(() => 'added')]);
  }
});

test('preserves repeated content within a gap but does not decide which duplicate disappeared', () => {
  const a = blocks('A', 'Opening', 'No prior approval.', 'No prior approval.', 'End');
  const withAddition = blocks('B', 'Opening', 'No prior approval.', 'New addendum', 'No prior approval.', 'End');
  assert.deepEqual(compareBlocks(a, withAddition), [{ id: 'D-01', type: 'added', after: withAddition[2] }]);
  const withRemoval = blocks('B', 'Opening', 'No prior approval.', 'End');
  assert.deepEqual(types(compareBlocks(a, withRemoval)), ['deleted', 'deleted', 'added']);
});

test('does not mutate frozen input and produces repeatable IDs and detached excerpt objects', () => {
  const old = Object.freeze({ location: 'A:6', text: 'Removed attachment' });
  const replacement = Object.freeze({ location: 'B:9', text: 'New signature instructions' });
  const a = Object.freeze([old]);
  const b = Object.freeze([replacement]);
  const changes = compareBlocks(a, b);
  assert.deepEqual(changes, compareBlocks(a, b));
  assert.notEqual(changes[0].before, old);
  assert.notEqual(changes[1].after, replacement);
});

test('bounds comparison by block count, per-block length and total per-side text', () => {
  assert.throws(() => compareBlocks({}, []), TypeError);
  assert.throws(() => compareBlocks([], [{ text: 'x' }]), TypeError);
  const many = Array.from({ length: 600 }, (_, i) => ({ location: i, text: `Clause ${i}` }));
  assert.deepEqual(compareBlocks(many, many), []);
  assert.throws(() => compareBlocks([...many, many[0]], []), /exceeds 600 blocks/);
  assert.throws(() => compareBlocks([], blocks('B', 'x'.repeat(6_001))), /exceeds 6000 UTF-16/);
  const large = Array.from({ length: 30 }, () => 'x'.repeat(6_000));
  assert.deepEqual(compareBlocks(blocks('A', ...large), blocks('B', ...large)), []);
  assert.throws(() => compareBlocks(blocks('A', ...large, 'x'), []), /exceeds 180000 UTF-16/);
});
