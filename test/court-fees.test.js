import assert from 'node:assert/strict';
import { test } from 'node:test';
import { apply, estimateCourtFees, inject, name } from '../plugins/consultation/index.js';

const estimatePreservation = amount => estimateCourtFees({
  propertyTotalYuan: 0, preservation: 'monetary', preservationAmountYuan: amount,
});

function assertNoCalculation(result, status, field) {
  assert.equal(result.status, status);
  assert.ok(result.issues.some(issue => issue.field === field));
  for (const key of ['acceptance', 'preservation', 'combined']) assert.ok(!Object.hasOwn(result, key), key);
}

const range = (minFen, maxFen) => ({ minFen, maxFen });

test('estimates the Alpha example without assuming a local base or equal preservation amounts', () => {
  const result = estimateCourtFees({ propertyTotalYuan: 6_470_000 });
  assert.equal(result.status, 'ok');
  assert.equal(result.currency, 'CNY');
  assert.equal(result.feeUnit, 'fen');
  assert.deepEqual(result.input, { propertyTotalYuan: 6_470_000, preservation: 'none' });
  assert.deepEqual(result.acceptance, {
    baseMinFen: 5_000, baseMaxFen: 30_000, propertySurchargeFen: 3_135_000, ...range(3_140_000, 3_165_000),
  });
  assert.ok(!Object.hasOwn(result, 'preservation'));
  assert.ok(!Object.hasOwn(result, 'combined'));
  assert.match(result.rule.acceptance, /第十三条第（二）项第1目/);
  assert.match(result.rule.preservation, /第十四条第（二）项/);
  assert.ok(result.rule.sourceUrl.startsWith('https://flk.npc.gov.cn/'));
  assert.ok(result.assumptions.some(line => line.includes('不适用简易程序')));

  const capped = estimateCourtFees({
    propertyTotalYuan: 6_470_000, preservation: 'monetary', preservationAmountYuan: 6_470_000,
  });
  assert.deepEqual(capped.acceptance, result.acceptance);
  assert.deepEqual(capped.preservation, { feeFen: 500_000 });
  assert.deepEqual(capped.combined, range(3_640_000, 3_665_000));

  const lowerAmount = estimateCourtFees({
    propertyTotalYuan: 6_470_000, preservation: 'monetary', preservationAmountYuan: 50_000,
  });
  assert.deepEqual(lowerAmount.acceptance, result.acceptance);
  assert.deepEqual(lowerAmount.preservation, { feeFen: 52_000 });
  assert.deepEqual(lowerAmount.combined, range(3_192_000, 3_217_000));
});

test('applies the divorce property threshold, precise half-fen rounding and confirmed bases', () => {
  for (const [total, surcharge] of [[0, 0], [199_999, 0], [200_000, 0], [200_001, 1], [200_002, 1], [200_003, 2]]) {
    assert.equal(estimateCourtFees({ propertyTotalYuan: total }).acceptance.propertySurchargeFen, surcharge, String(total));
  }
  for (const base of [50, 180, 300]) {
    const result = estimateCourtFees({ propertyTotalYuan: 200_003, divorceBaseYuan: base });
    assert.equal(result.input.divorceBaseYuan, base);
    assert.deepEqual(result.acceptance, {
      baseMinFen: base * 100, baseMaxFen: base * 100, propertySurchargeFen: 2,
      ...range(base * 100 + 2, base * 100 + 2),
    });
  }
});

test('applies the preservation flat fee, both progressive brackets, rounding and cap', () => {
  for (const [amount, fee] of [
    [0, 3_000], [999, 3_000], [1_000, 3_000], [1_001, 3_001], [99_999, 101_999], [100_000, 102_000],
    [100_001, 102_001], [100_002, 102_001], [100_003, 102_002], [895_998, 499_999], [895_999, 500_000], [896_000, 500_000],
    [896_002, 500_000], [6_470_000, 500_000],
  ]) {
    const result = estimatePreservation(amount);
    assert.equal(result.status, 'ok');
    assert.equal(result.input.preservationAmountYuan, amount);
    assert.equal(result.preservation.feeFen, fee, String(amount));
    assert.deepEqual(result.combined, range(5_000 + fee, 30_000 + fee));
  }
  const nonMonetary = estimateCourtFees({ propertyTotalYuan: 0, preservation: 'non_monetary' });
  assert.equal(nonMonetary.preservation.feeFen, 3_000);
  assert.ok(!Object.hasOwn(nonMonetary.input, 'preservationAmountYuan'));
});

test('omitted or unknown figures never silently become zero', () => {
  assertNoCalculation(estimateCourtFees({}), 'missing_input', 'propertyTotalYuan');
  const missing = estimateCourtFees({ propertyTotalYuan: 6_470_000, preservation: 'monetary' });
  assertNoCalculation(missing, 'missing_input', 'preservationAmountYuan');
  const both = estimateCourtFees({ preservation: 'monetary' });
  assert.deepEqual(both.issues.map(({ field, kind }) => ({ field, kind })), [
    { field: 'propertyTotalYuan', kind: 'missing' }, { field: 'preservationAmountYuan', kind: 'missing' },
  ]);
});

test('rejects bad or contradictory inputs without reflecting arbitrary case material', () => {
  const invalidAmounts = [-1, 1.2, '5000', null, true, NaN, Infinity, Number.MAX_SAFE_INTEGER + 1];
  for (const invalid of invalidAmounts) {
    assertNoCalculation(estimateCourtFees({ propertyTotalYuan: invalid }), 'invalid_input', 'propertyTotalYuan');
    assertNoCalculation(estimatePreservation(invalid), 'invalid_input', 'preservationAmountYuan');
  }
  for (const divorceBaseYuan of [49, 301, 79.5, '180', null]) {
    assertNoCalculation(estimateCourtFees({ propertyTotalYuan: 0, divorceBaseYuan }), 'invalid_input', 'divorceBaseYuan');
  }
  for (const preservation of ['none', 'non_monetary', undefined]) {
    assertNoCalculation(estimateCourtFees({ propertyTotalYuan: 0, preservation, preservationAmountYuan: 0 }),
      'invalid_input', 'preservationAmountYuan');
  }
  for (const preservation of [false, null, 'unsupported']) {
    assertNoCalculation(estimateCourtFees({ propertyTotalYuan: 0, preservation }), 'invalid_input', 'preservation');
  }
  for (const args of [null, [], { propertyTotalYuan: 0, 'private client data': 'secret content' }]) {
    const result = estimateCourtFees(args);
    assertNoCalculation(result, 'invalid_input', 'arguments');
    assert.doesNotMatch(JSON.stringify(result), /private client data|secret content/);
  }
});

test('keeps fen arithmetic exact within the entire accepted input range', () => {
  const result = estimateCourtFees({
    propertyTotalYuan: Number.MAX_SAFE_INTEGER, divorceBaseYuan: 300,
    preservation: 'monetary', preservationAmountYuan: Number.MAX_SAFE_INTEGER,
  });
  assert.equal(result.status, 'ok');
  const expectedSurcharge = (BigInt(Number.MAX_SAFE_INTEGER) - 200_000n + 1n) / 2n;
  assert.equal(BigInt(result.acceptance.propertySurchargeFen), expectedSurcharge);
  assert.equal(BigInt(result.combined.maxFen), expectedSurcharge + 30_000n + 500_000n);
});

test('registers law_court_fees with the DSH tools service and renders JSON results', async () => {
  assert.equal(name, 'law-consultation');
  assert.deepEqual(inject, ['tools']);
  const registered = [];
  apply({ tools: { register: definition => registered.push(definition) } });
  assert.equal(registered.length, 1);
  const [tool] = registered;
  assert.equal(tool.name, 'law_court_fees');
  assert.equal(tool.isConcurrencySafe(), true);
  assert.deepEqual(Object.keys(tool.parameters), ['propertyTotalYuan', 'divorceBaseYuan', 'preservation', 'preservationAmountYuan']);
  assert.equal(tool.output.schema.properties.acceptance.properties.minFen.type, 'integer');
  const args = { propertyTotalYuan: 0 };
  const result = await tool.execute(args, { signal: new AbortController().signal });
  assert.deepEqual(result, estimateCourtFees(args));
  assert.deepEqual(tool.output.render(args, result), [{ type: 'text', text: JSON.stringify(result) }]);
  assert.equal((await tool.execute({})).status, 'missing_input');
  await assert.rejects(tool.execute(args, { signal: AbortSignal.abort() }), { name: 'AbortError' });
});
