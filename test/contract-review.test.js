import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtemp, readFile, readdir, realpath, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { resolve } from 'node:path';
import { test } from 'node:test';
import { apply } from '../plugins/contracts/index.js';
import { extractDocx } from '../plugins/contracts/docx.js';
import { fixture, p, table } from './fixtures/docx.js';

const purchase = p('采购合同。乙方：____。') + p('交货日期：2026年2月30日。')
  + table('合同总价：人民币（大写）壹佰元整（小写）￥120.00元。')
  + p('验收无期限；验收后付款。付款随验收。') + p('按《中华人民共和国合同法》执行。');
const finding = {
  title: '无验收期限可能拖延结算', reason: '供应方收款依赖未约定期限的验收。期限由双方协商确认。',
  level: 'high', kind: 'commercial', location: '正文段 4', quote: '验收无期限', replacement: '验收期为书面约定的期限',
  basis: '第4段为验收付款商业联动；未作法律定性。',
};
const signal = new AbortController().signal;

async function setup(t, body = purchase) {
  const cwd = await realpath(await mkdtemp(resolve(tmpdir(), 'law-review-test-')));
  t.after(() => rm(cwd, { recursive: true }));
  const original = resolve(cwd, 'purchase.docx');
  const files = new Map([[original, fixture(body)]]);
  const tools = new Map(), commands = new Map(), events = [];
  let inheritedEventCount = 0, spawnCount = 0, mode = 'workspace-write', serviceEnforcement = 'full';
  const agent = { session: { id: 'review-session' } };
  const services = {
    sandboxPolicy: { resolve: () => ({ mode, workspaceRoot: cwd }) },
    sandbox: { async confine(argv, policy) { assert.equal(policy.mode, 'workspace-write'); assert.equal(policy.workspaceRoot, cwd); return { argv, enforcement: serviceEnforcement }; } },
    // Execute only the fixed writer for this unit test. This checks the argv,
    // binary pipe, stage cleanup and bytes; mounted confinement is tested separately.
    subprocess: {
      async resolveExecutable(path) { assert.equal(path, process.execPath); return path; },
      spawn(spec) {
        spawnCount++;
        const child = spawn(spec.argv[0], spec.argv.slice(1), { cwd: spec.cwd, stdio: ['pipe', 'ignore', 'inherit'], signal: spec.signal });
        return { stdin: child.stdin, done: once(child, 'close').then(([exitCode]) => ({ exitCode })) };
      },
    },
  };
  const ctx = {
    get: key => services[key], tools: { register: tool => tools.set(tool.name, tool) },
    commands: { register: command => commands.set(command.name, command) },
    workingDirectory: { ensure: async () => cwd },
    fs: {
      resolve: async (path, { cwd }) => resolve(cwd, path), processPath: path => path, processPathFromHostPath: path => path,
      stat: async path => path === cwd ? { type: 'directory' } : files.has(path) ? { type: 'file', version: 'file-v', size: files.get(path).length } : undefined,
      readBytes: async path => files.get(path),
    },
    sessionQuery: {
      async observeSession(id, options) {
        assert.equal(options.projectionMode, 'none');
        return { source: 'live', header: { id }, events: events.slice(), inheritedEventCount, [Symbol.dispose]() {} };
      },
    },
  };
  const mount = () => { tools.clear(); commands.clear(); apply(ctx); };
  mount();
  const run = async (name, args, { as = agent, commit = true } = {}) => {
    const tool = tools.get(name);
    const turn = 1, step = 1, callId = `call-${events.length}`;
    const result = await tool.execute(args, { agent: as, signal });
    if (commit) {
      events.push({ type: 'tool/call', seq: events.length, data: { turn, step, callId, name } });
      events.push({ type: 'tool/result', seq: events.length, data: {
        turn, step, message: { role: 'tool', toolCallId: callId }, meta: tool.output.presentationMeta?.(args, result),
      } });
    }
    return { result, model: JSON.parse(tool.output.render(args, result)[0].text) };
  };
  const read = args => run('contract_read', { path: 'purchase.docx', ...args });
  const publish = (documentId, findings = [finding]) => run('contract_review_publish', { documentId, stance: '卖方（弱势）', scope: '拟签中文采购，附件未提供；适用法待核。', findings });
  const exportDraft = (reportId, ids = 'f1', as = agent) => commands.get('contract-review-export').handler({ agent: as, rawInput: `${reportId} ${ids}`, signal });
  return { cwd, original, files, tools, events, run, read, publish, exportDraft, mount,
    inherited: n => { inheritedEventCount = n; }, editMode: value => { mode = value; }, enforcement: value => { serviceEnforcement = value; }, spawned: () => spawnCount };
}

test('synthetic procurement review, explicit selection, standalone revision bytes and durable replay', async t => {
  const env = await setup(t);
  const before = env.files.get(env.original);
  const { model } = await env.read();
  assert.equal(model.status, 'ok');
  assert.equal(model.total, 5);
  assert.equal(model.path, undefined);
  const checkText = model.checks.map(item => `${item.title} ${item.reason}`).join(' ');
  assert.match(checkText, /主体/);
  assert.match(checkText, /日期/);
  assert.match(checkText, /金额/);
  assert(!env.tools.has('contract-review-export'));
  const { result, model: report } = await env.publish(model.documentId, [finding, {
    title: '旧法引用待核', reason: '是否适用于签约/履行时点？不得整份机械替换。', level: 'medium', kind: 'legal',
    location: '正文段 5', quote: '《中华人民共和国合同法》', basis: '未核验；仅原文引用。',
  }]);
  assert.equal(result.status, 'ok', result.message);
  assert.equal(result.report.stance, '卖方（弱势）');
  assert.equal(result.report.findings[0].context.indexOf(finding.quote), result.report.findings[0].contextOffset);
  assert.equal(result.report.findings[0].replacement, finding.replacement);
  assert.equal(report.findings[0].quote, undefined);
  env.mount(); // A new plugin instance does not lose the addressable report.
  assert.equal((await env.exportDraft(report.reportId, 'f2')).kind, 'error');
  assert.equal((await env.exportDraft(report.reportId, 'f1,f1')).kind, 'error');
  const done = await env.exportDraft(report.reportId);
  assert.equal(done.kind, 'success', done.text);
  assert.match(done.text, /^合同修订稿-[\da-f-]+\.docx$/);
  assert.deepEqual(await readdir(env.cwd), [done.text]);
  const draft = await readFile(resolve(env.cwd, done.text));
  assert.match(extractDocx(draft).blocks[3].text, /^验收期为书面约定的期限/);
  assert.match(extractDocx(draft).warnings.join(' '), /修订标记/);
  assert.equal(env.files.get(env.original), before);
});

test('refuses stale, inherited and mismatched-session reports; enforces current sandbox policy', async t => {
  const env = await setup(t);
  const { model } = await env.read();
  const { result } = await env.publish(model.documentId);
  const { reportId } = result.report;
  env.editMode('read-only');
  assert.match((await env.exportDraft(reportId)).text, /只读/);
  env.editMode('workspace-write');
  env.enforcement('partial');
  assert.match((await env.exportDraft(reportId)).text, /无法完全隔离/);
  env.enforcement('full');
  assert.match((await env.exportDraft(reportId, 'f1', { session: { id: 'other' } })).text, /没有该报告/);
  env.inherited(env.events.length);
  assert.match((await env.exportDraft(reportId)).text, /没有该报告/);
  env.inherited(0);
  env.files.set(env.original, fixture(purchase + p('修改。')));
  assert.match((await env.exportDraft(reportId)).text, /原件已变化/);
  assert.equal(env.spawned(), 0);
  assert.deepEqual(await readdir(env.cwd), []);
});

test('pinned paging, partial coverage, exact and ambiguous anchors, and overlapping edits', async t => {
  const env = await setup(t, purchase + p('附录'.repeat(2700)) + p('例'.repeat(5500)) + p('下一条。'));
  const { model } = await env.read();
  assert(model.nextOffset > 0);
  assert(JSON.stringify(model).length <= 7500);
  assert.equal((await env.read({ offset: model.nextOffset })).model.status, 'error');
  assert.equal((await env.read({ offset: model.nextOffset, documentId: 'a'.repeat(64) })).model.status, 'error');
  assert.match((await env.read({ offset: model.nextOffset + 1, documentId: model.documentId })).model.message, /上一页/);
  assert.deepEqual(env.events.at(-1).data.meta, {});
  assert.match((await env.publish(model.documentId, [{ ...finding, location: '正文段 8', quote: '下一条。' }])).model.message, /未读取/);
  assert.match((await env.publish(model.documentId, [{ ...finding, quote: '不存在' }])).model.message, /证据不符/);
  assert.match((await env.publish(model.documentId, [{ ...finding, replacement: '字'.repeat(1601) }])).model.message, /长度/);
  assert.deepEqual(env.events.at(-1).data.meta, {});
  const { result } = await env.publish(model.documentId, [finding, { ...finding, quote: '验收' }, { ...finding, quote: '无期限；验收后付款' }]);
  assert.match(result.report.warnings.join(' '), /不代表全篇/);
  assert.equal(result.report.findings[1].anchorAmbiguous, true);
  assert.equal(result.report.findings[1].context, undefined);
  assert.match(result.report.findings[1].editIssue, /原文重复/);
  assert.deepEqual(result.report.findings[0].conflictIds, ['f3']);
  assert.deepEqual(result.report.findings[2].conflictIds, ['f1']);
  assert.match((await env.exportDraft(result.report.reportId, 'f1,f3')).text, /f1.*f3.*正文段 4.*重叠/);
  assert.equal(env.spawned(), 0);
  let next = model.nextOffset;
  while (next !== undefined) {
    const { model: page } = await env.read({ offset: next, documentId: model.documentId });
    assert.equal(page.status, 'ok', page.message);
    assert.equal(page.offset, next);
    assert.equal(page.documentId, model.documentId);
    next = page.nextOffset;
  }
  assert.doesNotMatch((await env.publish(model.documentId)).result.report.warnings.join(' '), /不代表全篇/);
});
