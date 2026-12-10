import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { test } from 'node:test';
import { pathToFileURL } from 'node:url';
import { apply } from '../plugins/documents/index.js';
import { fixture, p, table } from './fixtures/docx.js';

const path = '员工考勤.docx';
const rule = '迟到一次扣除当月绩效。';
const tableRule = '员工可在三个工作日内申请复核。';
const source = () => fixture(p(rule) + p(' ') + table(tableRule));
const exec = { agent: {}, signal: new AbortController().signal };

function tools(bytes = source(), opts = {}) {
  let current = bytes;
  const registered = new Map();
  apply({
    tools: { register(definition) {
      opts.validate?.assertObjectJsonSchema(definition.parameters);
      opts.validate?.assertSupportedJsonSchema(definition.output.schema);
      registered.set(definition.name, definition);
    } },
    workingDirectory: { ensure: async agent => { assert.equal(agent, exec.agent); return '/fixture'; } },
    fs: {
      async resolve(name, { cwd, signal }) {
        assert.equal(cwd, '/fixture');
        signal.throwIfAborted();
        return { name };
      },
      async stat(target) {
        if (target.name !== path) return null;
        return { type: 'file', size: current.length, version: opts.version?.() ?? 'v1' };
      },
      async readBytes(target, signal, max) {
        assert.equal(target.name, path);
        assert.equal(max, 8 * 1024 * 1024);
        signal.throwIfAborted();
        if (opts.readError) throw opts.readError;
        return current;
      },
    },
  });
  function run(name) {
    return async (args, context = exec) => {
      const tool = registered.get(name);
      const input = { path, ...args };
      if (opts.validate) assert.deepEqual(opts.validate.validateJsonSchemaValue(tool.parameters, input, ''), []);
      const result = await tool.execute(input, context);
      if (opts.validate) assert.deepEqual(opts.validate.validateJsonSchemaValue(tool.output.schema, result, ''), []);
      return result;
    };
  }
  return {
    read: run('policy_review_read'), report: run('policy_review_report'),
    renderReport: (args, result) => registered.get('policy_review_report').output.render(args, result)[0].text,
    replace: bytes => { current = bytes; },
  };
}

const draft = snapshot => ({
  snapshot, reviewedThrough: 2, scopeNote: '上海员工考勤制度，版本日期未提供；限于可提取正文和表格。',
  findings: [{
    category: 'text_risk', priority: 'high', anchors: [{ blockId: 1, quote: rule }, { blockId: 2, quote: '申请复核。' }],
    reason: '条款未列扣减条件和计算规则。', suggestion: '在处理前书面告知认定依据、计算方式和复核途径。',
    basisStatus: 'pending', basis: '待核适用的工资支付规范及绩效规则。',
  }],
  missingMaterials: ['未见征求意见和公示记录；待核制度的制定程序。'],
});

test('returns stable ids and paragraph or table locations, validating literal quotes independently', async () => {
  const t = tools();
  const page = await t.read();
  assert.equal(page.status, 'ok');
  assert.match(page.snapshot, /^[a-f0-9]{64}$/);
  assert.equal(page.nextOffset, undefined);
  assert.deepEqual(page.blocks, [
    { id: 1, location: '正文段 1', text: rule },
    { id: 2, location: '表 1 · 行 1 · 单元格 1 · 段 3', text: tableRule },
  ]);
  const report = await t.report(draft(page.snapshot));
  assert.equal(report.status, 'ok');
  assert.equal(report.coverage, 'extracted_text_only');
  assert.equal(report.findings[0].anchors[1].location, page.blocks[1].location);
  assert.match(report.missingMaterials[0], /未见.*待核/);
  assert.match(report.note, /法律判断.*未经本工具验证/);
});

test('binds pagination and report to file bytes and rejects bad cursors', async () => {
  const body = Array.from({ length: 45 }, (_, i) => p(`第${i + 1}段` + '甲'.repeat(350))).join('');
  const t = tools(fixture(body));
  const first = await t.read();
  assert.equal(first.totalBlocks, 45);
  assert(first.nextOffset > 0 && first.nextOffset < 20, 'long content uses size-based pagination');
  assert.equal((await t.read({ offset: first.nextOffset })).code, 'invalid_input');
  assert.equal((await t.read({ offset: -1 })).code, 'invalid_input');
  assert.equal((await t.read({ offset: first.totalBlocks, snapshot: first.snapshot })).code, 'invalid_input');
  const ids = first.blocks.map(block => block.id);
  let page = first;
  while (page.nextOffset !== undefined) {
    page = await t.read({ offset: page.nextOffset, snapshot: first.snapshot });
    assert.equal(page.snapshot, first.snapshot);
    ids.push(...page.blocks.map(block => block.id));
  }
  assert.deepEqual(ids, Array.from({ length: 45 }, (_, i) => i + 1));
  t.replace(fixture(p('修改版') + body));
  assert.equal((await t.read({ offset: first.nextOffset, snapshot: first.snapshot })).code, 'document_changed');
  assert.equal((await t.report(draft(first.snapshot))).code, 'document_changed');
});

test('rejects invented, misplaced, missing, or out-of-scope anchors and invalid report fields', async () => {
  const t = tools();
  const { snapshot } = await t.read();
  const args = draft(snapshot);
  args.reviewedThrough = 1;
  args.findings[0].anchors = [{ blockId: 1, quote: '迟到…绩效' }, { blockId: 2, quote: tableRule }, { blockId: 3, quote: rule }];
  const response = await t.report(args);
  assert.equal(response.code, 'anchor_mismatch');
  assert.equal(response.findings, undefined);
  assert.deepEqual(response.issues.map(issue => issue.blockId), [1, 2, 3]);
  assert.equal((await t.report({ ...draft(snapshot), reviewedThrough: 3 })).code, 'invalid_input');
  assert.equal((await t.report({ ...draft(snapshot), snapshot: undefined })).code, 'invalid_input');
  const missingBasis = draft(snapshot);
  delete missingBasis.findings[0].basis;
  assert.equal((await t.report(missingBasis)).code, 'invalid_input');
});

test('partial review and extraction warnings remain visible even with no findings', async () => {
  const t = tools(fixture(p(rule) + table(tableRule), { 'word/comments.xml': 'unread' }));
  const page = await t.read();
  assert.match(page.warnings.join(' '), /未提取.*批注/);
  const result = await t.report({ ...draft(page.snapshot), findings: [] });
  assert.equal(result.coverage, 'limited');
  assert.deepEqual(result.warnings, page.warnings);
  assert.match(result.note, /未列问题不等于无风险/);
  const clean = tools();
  const cleanPage = await clean.read();
  const partial = await clean.report({ ...draft(cleanPage.snapshot), reviewedThrough: 1, findings: [] });
  assert.equal(partial.coverage, 'limited');
  assert.deepEqual(partial.warnings, []);
});

test('fails closed on unreadable, unsupported, changed or cancelled input', async () => {
  assert.equal((await tools().read({ path: 'old.doc' })).code, 'invalid_input');
  assert.equal((await tools().read({ path: 'missing.docx' })).code, 'file_unavailable');
  assert.equal((await tools(Buffer.from('garbage')).read()).code, 'unsupported_document');
  assert.equal((await tools(Buffer.alloc(8 * 1024 * 1024 + 1)).read()).code, 'unsupported_document');
  const readError = Object.assign(new Error('file denied'), { code: 'FS_PERMISSION_DENIED' });
  assert.equal((await tools(source(), { readError }).read()).code, 'file_unavailable');
  let version = 0;
  assert.equal((await tools(source(), { version: () => ++version }).read()).code, 'document_changed');
  await assert.rejects(tools().read({}, { ...exec, signal: AbortSignal.abort() }), { name: 'AbortError' });
});

test('bounds serialized pages and renders a compact verification summary', async () => {
  const oversized = tools(fixture(p('"'.repeat(5000))));
  assert.equal((await oversized.read()).code, 'unsupported_document');
  const t = tools(fixture(p(rule) + p('甲'.repeat(6000)) + table(tableRule)));
  const page = await t.read();
  assert(JSON.stringify(page).length <= 7000);
  const args = { ...draft(page.snapshot), reviewedThrough: 3 };
  args.findings = Array.from({ length: 24 }, () => ({
    ...args.findings[0], reason: '待核'.repeat(200), suggestion: '建议'.repeat(100),
    anchors: [{ blockId: 1, quote: rule }, { blockId: 3, quote: tableRule }],
  }));
  const result = await t.report(args);
  assert.equal(result.status, 'ok');
  assert(JSON.stringify(result).length > 8192);
  const rendered = t.renderReport(args, result);
  assert(rendered.length < 8192);
  const summary = JSON.parse(rendered);
  assert.equal(summary.declaredReviewedThrough, 3);
  assert.equal(summary.verifiedLocations.length, 24);
  assert.deepEqual(summary.verifiedLocations[0], result.findings[0].anchors.map(({ quote, ...anchor }) => anchor));
});

test('installed Harness accepts tool schemas and canonical result variants', { skip: !process.env.DSH_INSTALL_DIR }, async () => {
  const require = createRequire(join(process.env.DSH_INSTALL_DIR, 'package.json'));
  const validate = await import(pathToFileURL(require.resolve('@deepseek-ai/dsh-tools')));
  const t = tools(source(), { validate });
  const page = await t.read();
  assert.equal(page.status, 'ok');
  assert.equal((await t.read({ offset: -1 })).status, 'error');
  const args = draft(page.snapshot);
  assert.equal((await t.report(args)).status, 'ok');
  args.findings[0].anchors[0].quote = '捏造的原文';
  assert.equal((await t.report(args)).code, 'anchor_mismatch');
});
