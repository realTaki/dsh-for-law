import assert from 'node:assert/strict';
import { test } from 'node:test';
import { inspectContract } from '../plugins/contracts/review-rules.js';

const blocks = (...texts) => texts.map((text, i) => ({ location: `正文段 ${i + 1}`, text }));
const quotes = (...texts) => inspectContract(blocks(...texts)).map(({ quote }) => quote);

function assertAnchored(source, findings) {
  for (const item of findings) {
    assert.deepEqual(Object.keys(item).sort(), ['level', 'location', 'quote', 'reason', 'title']);
    const block = source.find(block => block.location === item.location);
    assert.ok(block && item.quote.length <= 120 && item.quote.trim() && block.text.includes(item.quote), JSON.stringify(item));
    assert.match(item.level, /^(high|medium|low)$/);
  }
}

test('reports only explicit impossibilities in complete dates and preserves source spelling', () => {
  const source = blocks(
    '生效于２０２３年２月２９日；交付日为2024 年 4 月 31 日。',
    '交货日期：2026/13/01；签署日期为二〇二六年十一月三十一日。',
    '付款日期: 2026-01-00；自2026.01.01至2026.02.30。',
    '1900年2月29日；2000年2月29日；2024年2月29日。',
  );
  const output = inspectContract(source);
  assertAnchored(source, output);
  assert.deepEqual(output.map(({ quote }) => quote), [
    '２０２３年２月２９日', '2024 年 4 月 31 日', '2026/13/01', '二〇二六年十一月三十一日',
    '2026-01-00', '2026.02.30', '1900年2月29日',
  ]);
  assert.ok(output.every(item => item.level === 'high' && /日期/.test(item.title)));
});

test('does not infer dates calendar, missing components, samples, date order or version numbers', () => {
  assert.deepEqual(quotes(
    '签署日期为____年__月__日。每年2月29日复核。',
    '农历：2025年2月30日；阴历 2025-02-30。',
    '签署示例：2025年2月30日不得填写。',
    '设备版本号为2026.13.01，合同编码为PO2026-13-01。',
    '有效期自2026年12月31日至2026年1月1日。',
  ), []);
});

test('compares one clearly paired RMB amount in exact fen and retains raw quotes', () => {
  const source = blocks(
    '合同总价：人民币（大写）壹万零伍佰陆拾元整（小写）￥１０，５６０．０１元。',
    '小写金额：100.40元，大写金额：壹佰元伍角。',
    '合计大写：壹亿零贰元叁分（¥100,000,002.04）。',
    '价款人民币陸仟圓整（￥6,001.00）；税费大写：貳圓伍分，小写：￥2.03。',
    '合同金额大写：壹亿贰仟叁佰万元整，小写：120,000,000元。',
  );
  const output = inspectContract(source);
  assertAnchored(source, output);
  assert.deepEqual(output.map(({ quote }) => quote), [
    '（大写）壹万零伍佰陆拾元整（小写）￥１０，５６０．０１元',
    '小写金额：100.40元，大写金额：壹佰元伍角',
    '大写：壹亿零贰元叁分（¥100,000,002.04）', '人民币陸仟圓整（￥6,001.00）',
    '大写：貳圓伍分，小写：￥2.03', '大写：壹亿贰仟叁佰万元整，小写：120,000,000元',
  ]);
  assert.ok(output.every(item => item.level === 'high' && /金额/.test(item.title)));
});

test('does not compare equal, malformed, foreign or ambiguously paired amounts', () => {
  assert.deepEqual(quotes(
    '人民币（大写）：壹万零伍拾元零陆分，（小写）：￥10,050.06元。',
    '（小写）：￥105,002.10元，（大写）：壹拾万伍仟零贰圆壹角正。',
    '大写：壹佰元叁角；小写：￥100.29元。',
    '价款大写：壹佰元整，预付款小写：90元。',
    '大写：壹佰元整，小写：99元，大写：贰佰元整，小写200元。',
    '大写：壹佰元整，小写：99万元。',
    '大写：壹佰元整，小写：99.999元。',
    '大写：壹万元整，小写：10,00元。',
    '大写：壹万伍元，小写：15000元。',
    '大写：壹元伍分整，小写：1.15元。',
    '美元大写：壹佰元整，小写：99元。',
    '人民币壹佰元整（99）。',
    '宣贯：大写：壹佰元整。',
    '小写：450.00元。',
  ), []);
});

test('different placeholder styles and adjacent fields have exact paragraph/table anchors', () => {
  const source = [
    ...blocks('  甲方（采购方）：＿＿＿　乙方（供货方）：【待填写】', '采购方名称：　\n法定代表人：______；统一社会信用代码：［　］'),
    { location: '表 1 · 行 2 · 单元格 3 · 段 5', text: '联系地址：﹏﹏﹏；开户行：——；联系人：（ ）；银行账号：………' },
    { location: '正文段 6', text: '供应商：' },
    { location: '正文段 7', text: '采购人：示例采购公司' },
  ];
  const output = inspectContract(source);
  assertAnchored(source, output);
  assert.deepEqual(output.map(({ location, quote }) => [location, quote]), [
    ['正文段 1', '甲方（采购方）：＿＿＿'], ['正文段 1', '乙方（供货方）：【待填写】'],
    ['正文段 2', '采购方名称：'], ['正文段 2', '法定代表人：______'], ['正文段 2', '统一社会信用代码：［　］'],
    ['表 1 · 行 2 · 单元格 3 · 段 5', '联系地址：﹏﹏﹏'], ['表 1 · 行 2 · 单元格 3 · 段 5', '开户行：——'],
    ['表 1 · 行 2 · 单元格 3 · 段 5', '联系人：（ ）'], ['表 1 · 行 2 · 单元格 3 · 段 5', '银行账号：………'],
    ['正文段 6', '供应商：'],
  ]);
});

test('does not confuse table labels, possible continuation, party labels in prose or intentionally omitted values', () => {
  const source = [
    ...blocks('甲方：', '某采购单位', '乙方：\n某供应单位', '乙方名称：示例公司（  ）', '开户行：不适用；联系人：/；地址：—',
      '本合同提及甲方，但无须重复填写。', '甲方（盖章）：______'),
    { location: '表 1 · 行 2 · 单元格 1 · 段 6', text: '法定代表人：' },
    { location: '表 1 · 行 2 · 单元格 2 · 段 7', text: '王某' },
    { location: '表 1 · 行 3 · 单元格 1 · 段 8', text: '统一社会信用代码' },
  ];
  assert.deepEqual(inspectContract(source), []);
});

test('reports only visible placeholders in the cell immediately after a table field label', () => {
  const source = [
    { location: '表 2 · 行 1 · 单元格 1 · 段 2', text: '乙方名称' },
    { location: '表 2 · 行 1 · 单元格 2 · 段 3', text: ' ［ 待填写 ］ ' },
    { location: '表 2 · 行 2 · 单元格 1 · 段 4', text: '采购方名称' },
    { location: '表 2 · 行 2 · 单元格 3 · 段 6', text: '________' },
    { location: '表 2 · 行 3 · 单元格 1 · 段 7', text: '授权代表：' },
    { location: '表 2 · 行 4 · 单元格 2 · 段 8', text: '【 】' },
  ];
  const output = inspectContract(source);
  assertAnchored(source, output);
  assert.deepEqual(output.map(({ location, quote }) => [location, quote]), [[source[1].location, '［ 待填写 ］']]);
});

test('flags an express parallel dispute route as a clue, not a validity conclusion', () => {
  const source = blocks(
    '本合同争议应提交北京仲裁委员会仲裁，或向甲方住所地人民法院提起诉讼。',
    '争议解决：由当地人民法院管辖，亦可申请仲裁。',
    '本合同纠纷通过仲裁或者诉讼解决。',
    '争议解决方式：仲裁或诉讼。',
    '任何一方可提交上海仲裁委员会，也可以向有管辖权的人民法院起诉。',
  );
  const output = inspectContract(source);
  assertAnchored(source, output);
  assert.deepEqual(output.map(({ quote }) => quote), [
    '提交北京仲裁委员会仲裁，或向甲方住所地人民法院提起诉讼',
    '由当地人民法院管辖，亦可申请仲裁',
    '纠纷通过仲裁或者诉讼解决',
    '争议解决方式：仲裁或诉讼',
    '提交上海仲裁委员会，也可以向有管辖权的人民法院起诉',
  ]);
  assert.ok(output.every(item => /线索/.test(item.title) && /不据此判断约定效力/.test(item.reason)));
});

test('does not flag blocked/conditional or ancillary routes, litigation expenses, or quantify preferences', () => {
  assert.deepEqual(quotes(
    '发生争议时提交仲裁，任何一方不得向人民法院提起诉讼。',
    '提交仲裁，同时可向人民法院申请财产保全。',
    '提交仲裁；仲裁不予受理的，可向人民法院提起诉讼。',
    '专利争议提交仲裁；其他争议可向人民法院起诉。',
    '仲裁或诉讼费用由败诉方负担。',
    '交付后180日付款；违约金为合同金额的30%；采购人单方解除。',
  ), []);
});

test('findings are ordered by anchor, deterministic, bounded, and do not borrow text from another block', () => {
  const source = blocks('甲方：___；采购价大写：壹佰元整，小写：99元；交付于2026年2月30日。',
    `乙方：${'_'.repeat(500)}。`, '价款大写：壹万元整', '小写：9,000元');
  const output = inspectContract(source);
  assertAnchored(source, output);
  assert.deepEqual(output.map(({ quote }) => quote), ['甲方：___', '大写：壹佰元整，小写：99元', '2026年2月30日']);
  assert.deepEqual(inspectContract(source), output);
  assert.deepEqual(inspectContract([]), []);
});
