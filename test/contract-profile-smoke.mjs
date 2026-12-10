// Test-only plugin: copy outside the suite package before mounting via --patch.
// Optionally set LAW_CONTRACT_SMOKE_DOCX to an absolute path to a synthetic DOCX
// whose first paragraph is '付款期限为30日。'. Run only on a disposable profile.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { dirname, basename, join } from 'node:path';
import { setTimeout } from 'node:timers/promises';

export const name = 'law-contract-profile-smoke';
export const inject = ['agentPresets', 'tools', 'skills', 'agents', 'commands', 'sessionQuery'];

async function verifyExecution(ctx, signal, file) {
  const { agent, dispose } = await ctx.agents.create({
    sessionId: randomUUID(), meta: { cwd: dirname(file), agentPreset: 'legal-workbench' }, signal,
    setup: async agentCtx => { await ctx.agentPresets.mount(agentCtx, 'legal-workbench'); },
  });
  try {
    assert(ctx.commands.find(agent, 'contract-review-export'));
    agent.session.append('turn/start', { turn: 1 });
    async function run(step, name, args) {
      agent.session.append('step/start', { turn: 1, step });
      const call = { type: 'tool-call', id: `legal-smoke-${step}`, name, arguments: JSON.stringify(args) };
      const { results: [{ result }] } = await ctx.tools.execute({ calls: [call], agent, signal, log: { turn: 1, step } });
      agent.session.append('step/end', { turn: 1, step });
      assert.equal(result.isError, false, JSON.stringify(result));
      return result;
    }
    const read = await run(1, 'contract_read', { path: basename(file) });
    const page = JSON.parse(read.content[0].text);
    assert.equal(page.status, 'ok', page.message);
    assert.equal(page.blocks[0].text, '付款期限为30日。');
    const publish = await run(2, 'contract_review_publish', {
      documentId: page.documentId, stance: '供应商', scope: '合成采购夹具，不联网。',
      findings: [{ title: '付款期限待协商', level: 'low', kind: 'commercial', reason: '已收到替代报价。', location: '正文段 1', quote: '30日', replacement: '45日' }],
    });
    const report = JSON.parse(publish.content[0].text);
    assert.equal(report.status, 'ok', report.message);
    const observation = await ctx.sessionQuery.observeSession(agent.session.id, { projectionMode: 'none', signal });
    try {
      const event = observation.events.find(event => event.type === 'tool/result' && event.data.meta?.contractReview?.reportId === report.reportId);
      assert.equal(event?.data.meta.contractReview.findings[0].replacement, '45日');
    } finally { observation[Symbol.dispose](); }
    const rejected = await ctx.commands.execute(agent, `/contract-review-export ${report.reportId} f2`, [], signal);
    assert.equal(rejected?.result.kind, 'error');
    assert.match(rejected.result.text, /不存在/);
  } finally { await dispose(); }
}

export function apply(ctx) {
  const controller = new AbortController();
  ctx.effect(() => () => controller.abort());
  void verify(ctx, controller.signal).then(
    () => console.log('LAW_CONTRACT_PROFILE_SMOKE_PASS'),
    error => { if (!controller.signal.aborted) console.error('LAW_CONTRACT_PROFILE_SMOKE_FAIL', error); },
  );
}

async function verify(ctx, signal) {
  const deadline = Date.now() + 12_000;
  while (!(await ctx.agentPresets.list()).some(preset => preset.id === 'legal-workbench')) {
    assert(Date.now() < deadline, 'legal-workbench did not register');
    await setTimeout(100, undefined, { signal });
  }
  const legal = await ctx.agentPresets.acquireScope('legal-workbench');
  try {
    for (const name of ['contract_diff', 'contract_read', 'contract_review_publish']) {
      assert(ctx.tools.get(name, legal.key), `${name} not registered`);
    }
    assert(!ctx.tools.get('contract-review-export', legal.key), 'export must not be a model tool');
    const contract = await ctx.skills.get('law-contract', { scope: legal.key, signal });
    assert(contract?.path, 'contract entry is not registered');
    for (const [branch, tools] of [
      ['single-contract', ['contract_read', 'contract_review_publish']],
      ['version-diff', ['contract_diff']],
    ]) {
      const path = `branches/${branch}.md`;
      assert.ok(contract.content.includes(`(${path})`), `contract entry must link ${path}`);
      const content = readFileSync(join(dirname(contract.path), path), 'utf8');
      for (const tool of tools) assert.ok(content.includes('`' + tool), `${branch} must explain ${tool}`);
      if (branch === 'version-diff') assert.match(content, /试用|尚待补齐|未完成/);
    }
  } finally {
    await legal[Symbol.asyncDispose]();
  }
  const standard = await ctx.agentPresets.acquireScope('standard');
  try {
    for (const name of ['contract_diff', 'contract_read', 'contract_review_publish']) {
      assert(!ctx.tools.get(name, standard.key), `${name} escaped legal scope`);
    }
    assert(!await ctx.skills.get('law-contract', { scope: standard.key, signal }), 'contract entry escaped legal scope');
  } finally {
    await standard[Symbol.asyncDispose]();
  }
  if (process.env.LAW_CONTRACT_SMOKE_DOCX) await verifyExecution(ctx, signal, process.env.LAW_CONTRACT_SMOKE_DOCX);
}
