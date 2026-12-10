import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { renderCitationReport } from '../skills/law-research/scripts/citation-report.mjs';

const demo = JSON.parse(readFileSync(new URL('./fixtures/citation-report-demo.json', import.meta.url), 'utf8'));

test('report has localized positions, excerpt highlights, ordered issues and collapsed hits', () => {
  const html = renderCitationReport(demo);
  assert.match(html, /虚构样稿/);
  assert.match(html, /列入报告<\/dt><dd>4.*问题与待复核<\/dt><dd>3.*已回读来源<\/dt><dd>1/);
  assert.match(html, /<mark>《合同法》第六十条<\/mark>/);
  assert.match(html, /第 8 行[\s\S]*第 12 行[\s\S]*第 19 行[\s\S]*<details><summary>其他结果 · 1 处<\/summary>[\s\S]*第 24 行/);
  assert.doesNotMatch(html, /<script|<img|<iframe|<link/);
});

test('report renders all document inputs as inert text', () => {
  const input = `<img src=x onerror="alert('x')">`;
  const html = renderCitationReport({title:input, items:[{
    ...demo.items[1], file:input, location:input, citation:input, context:`before ${input}`, note:input, source:input,
  }]});
  assert.doesNotMatch(html, /<img/);
  assert.match(html, /<mark>&lt;img src=x onerror=&quot;alert\(&#39;x&#39;\)&quot;&gt;<\/mark>/);
  assert.match(html, /default-src 'none'/);
});

test('report requires evidence for sourced entries and rejects local confirmation', () => {
  for (const item of [{...demo.items[1], source:''}, {...demo.items[0], status:'supported'}, {...demo.items[3], stage:'source', source:'source'}]) {
    assert.throws(() => renderCitationReport({title:'test', items:[item]}), /entry #1/);
  }
  assert.match(renderCitationReport({title:'test', items:[]}), /不等于所有引用已核实/);
});
