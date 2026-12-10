// Test-only Host overlay. Never mount in the distributable patch.
// In a disposable profile, set LAW_POLICY_SMOKE_DOCX to the absolute path of
// a synthetic DOCX with '迟到一次扣减绩效。' as its sole body paragraph.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { basename, dirname, isAbsolute, join, resolve } from 'node:path';
import { setTimeout } from 'node:timers/promises';

export const name = 'law-profile-smoke';
export const inject = ['agentPresets', 'systemPrompt', 'skills', 'tools', 'permissionPresets', 'agents'];

async function checkPolicyExecution(ctx, signal, fixturePath) {
  assert(isAbsolute(fixturePath), 'LAW_POLICY_SMOKE_DOCX must be absolute');
  const path = basename(fixturePath);
  const scope = 'legal-workbench';
  const { agent, dispose } = await ctx.agents.create({
    sessionId: randomUUID(), meta: { cwd: dirname(fixturePath), agentPreset: scope }, signal,
    setup: async agentCtx => { await ctx.agentPresets.mount(agentCtx, scope); },
  });
  try {
    agent.session.append('turn/start', { turn: 1 });
    async function run(step, name, args) {
      agent.session.append('step/start', { turn: 1, step });
      const call = { type: 'tool-call', id: `policy-smoke-${step}`, name, arguments: JSON.stringify(args) };
      const { results: [{ result }] } = await ctx.tools.execute({ calls: [call], agent, signal, log: { turn: 1, step } });
      agent.session.append('step/end', { turn: 1, step });
      assert.equal(result.isError, false, JSON.stringify(result));
      return JSON.parse(result.content[0].text);
    }
    const page = await run(1, 'policy_review_read', { path });
    assert.equal(page.status, 'ok', page.message);
    assert.deepEqual(page.blocks, [{ id: 1, location: '正文段 1', text: '迟到一次扣减绩效。' }]);
    const finding = {
      category: 'text_risk', priority: 'high', anchors: [{ blockId: 1, quote: '扣减绩效' }],
      reason: '合成材料未列计算条件。', suggestion: '列明处理条件、计算方式和复核途径。',
      basisStatus: 'pending', basis: '合成样例，不查询外部法源。',
    };
    const draft = {
      path, snapshot: page.snapshot, reviewedThrough: 1, scopeNote: '合成材料；仅用于集成测试。',
      findings: [finding], missingMaterials: [],
    };
    const report = await run(2, 'policy_review_report', draft);
    assert.equal(report.status, 'ok', report.message);
    assert.equal(report.coverage, 'extracted_text_only');
    assert.deepEqual(report.verifiedLocations, [[{ blockId: 1, location: '正文段 1' }]]);
    const rejected = await run(3, 'policy_review_report', {
      ...draft, findings: [{ ...finding, anchors: [{ blockId: 1, quote: '原文不存在' }] }],
    });
    assert.equal(rejected.status, 'error');
    assert.equal(rejected.code, 'anchor_mismatch');
  } finally {
    await dispose();
  }
}

// Exercise the actual skill and file-reader tools without asking a model to route.
async function checkSkillResources(ctx, signal, skillsRoot) {
  const scope = 'legal-workbench';
  const { agent, dispose } = await ctx.agents.create({
    sessionId: randomUUID(), meta: { cwd: process.cwd(), agentPreset: scope }, signal,
    setup: async agentCtx => { await ctx.agentPresets.mount(agentCtx, scope); },
  });
  try {
    agent.session.append('turn/start', { turn: 1 });
    let step = 0;
    async function run(name, args) {
      step += 1;
      agent.session.append('step/start', { turn: 1, step });
      const call = { type: 'tool-call', id: `skill-smoke-${step}`, name, arguments: JSON.stringify(args) };
      const { results: [{ result }] } = await ctx.tools.execute({ calls: [call], agent, signal, log: { turn: 1, step } });
      agent.session.append('step/end', { turn: 1, step });
      assert.equal(result.isError, false, JSON.stringify(result));
      return result.content.filter(part => part.type === 'text').map(part => part.text).join('\n');
    }
    async function load(name) {
      const text = await run('skill', { name });
      const base = text.match(/^Base directory for this skill: (\/[^\n]+)$/m)?.[1];
      const entry = text.match(/入口文件：`([^`]+)`/)?.[1];
      assert.equal(resolve(base ?? ''), skillsRoot);
      assert.equal(entry, `${name}/SKILL.md`);
      return { path: join(base, entry), text };
    }
    async function follow(from, link) {
      assert.ok(from.text.includes(`(${link})`), `${from.path} does not link to ${link}`);
      const path = resolve(dirname(from.path), link);
      return { path, text: await run('read', { file_path: path }) };
    }
    const drafting = await load('law-drafting');
    const catalog = await follow(drafting, 'CATALOG.md');
    assert.match(catalog.text, /民事答辩状\(一审\)\s*\|\s*\|\s*\|/);
    const guide = await follow(catalog, 'documents/ordinary/ip-registration/software-copyright/GUIDE.md');
    assert.match(guide.text, /先列收录计划，不直接生成/);

    const tasks = await load('law-workbench-tasks');
    const consultation = await load('law-consultation');
    const link = '../tasks/calculation-and-deadlines/amounts.md';
    assert.ok(consultation.text.includes(`(${link})`));
    const amounts = await follow(tasks, link);
    assert.equal(amounts.path, resolve(dirname(consultation.path), link));
    assert.match(amounts.text, /law_court_fees/);
  } finally {
    await dispose();
  }
}

export function apply(ctx) {
  const controller = new AbortController();
  ctx.effect(() => () => controller.abort());
  void check(ctx, controller.signal).then(
    () => console.log('LAW_PROFILE_SMOKE_PASS'),
    error => { if (!controller.signal.aborted) console.error('LAW_PROFILE_SMOKE_FAIL', error); },
  );
}

async function check(ctx, signal) {
  const sectionNames = ['behavior', 'workspace', 'tools', 'user-profile'];
  const maxTime = Date.now() + 8000;
  while (!(await ctx.agentPresets.list()).some(preset => preset.id === 'legal-workbench')) {
    if (Date.now() >= maxTime) throw new Error('legal-workbench not registered');
    await setTimeout(100, undefined, { signal });
  }
  const permissions = ctx.permissionPresets.catalog();
  assert.deepEqual(permissions.options.map(({ value }) => value), ['danger-full-access']);
  assert.deepEqual(permissions.defaultOptions.map(({ value }) => value), ['danger-full-access']);
  assert.equal(permissions.defaultPreset, 'danger-full-access');

  const inventory = await ctx.agentPresets.compositionInventory();
  const law = inventory.find(preset => preset.id === 'legal-workbench');
  assert(!law.broken, law.broken);
  assert.equal(law.isDefault, true);
  assert.equal((await ctx.agentPresets.resolve()).id, 'legal-workbench');
  for (const id of ['law-templates', 'law-skills', 'law-research', 'law-sources', 'law-consultation', 'law-contracts', 'law-documents', 'law-browser', 'tool-web', 'tool-ask-user']) {
    assert.equal(law.rows.find(row => row.entryId === id)?.fiberState, 2, `${id} is not Active`);
  }
  const skillNames = [
    'law-consultation', 'law-contract', 'law-drafting', 'law-compliance', 'law-research', 'law-workbench-tasks',
  ];
  let skillsRoot;
  for (const id of ['legal-workbench', 'standard']) {
    const scope = await ctx.agentPresets.acquireScope(id);
    try {
      const { sections } = await ctx.systemPrompt.assemble({ scope: scope.key });
      const text = new Map(sections.map(section => [section.name, section.text]));
      const isLegal = id === 'legal-workbench';
      assert.equal(Boolean(ctx.tools.get('contract_diff', scope.key)), isLegal);
      for (const name of ['policy_review_read', 'policy_review_report']) {
        assert.equal(Boolean(ctx.tools.get(name, scope.key)), isLegal, name);
      }
      assert.equal(Boolean(ctx.tools.get('law_cite_sources', scope.key)), isLegal);
      const fees = ctx.tools.get('law_court_fees', scope.key);
      assert.equal(Boolean(fees), isLegal);
      if (fees) {
        const result = await fees.execute({ propertyTotalYuan: 6470000 }, { signal });
        assert.equal(result.status, 'ok');
        assert.equal(result.acceptance.minFen, 3140000);
        assert.equal(result.acceptance.maxFen, 3165000);
      }
      const lookup = ctx.tools.get('law_lookup', scope.key);
      assert.equal(Boolean(lookup), isLegal);
      if (lookup) {
        const result = await lookup.execute({ keyword: '中华人民共和国民法典', offline: true, limit: 1 }, { signal });
        assert.equal(result.status, 'ok');
        assert.equal(result.online, 'skipped');
        assert.equal(result.results[0].title, '中华人民共和国民法典');
        const provisions = await lookup.execute({ keyword: '中华人民共和国民法典', articles: [1079, 1087], offline: true }, { signal });
        assert.equal(provisions.status, 'ok');
        assert.deepEqual(provisions.results.map(article => article.article), [1079, 1087]);
        assert.deepEqual(provisions.missingArticles, []);
      }
      const options = { scope: scope.key, signal };
      for (const name of skillNames) {
        const skill = await ctx.skills.get(name, options);
        assert.equal(Boolean(skill), isLegal, name);
        if (!skill) continue;
        assert.equal(skill.source, 'bundled');
        assert.equal(skill.resourceBase?.kind, 'directory');
        skillsRoot ??= resolve(skill.resourceBase.path);
        assert.equal(resolve(skill.resourceBase.path), skillsRoot);
        assert.equal(skill.path, join(skillsRoot, name, 'SKILL.md'));
      }
      // The service sorts its catalog; the unit test separately checks registration order.
      const catalog = (await ctx.skills.list(options)).filter(skill => skill.source === 'bundled' && (
        (skill.resourceBase?.kind === 'directory' && resolve(skill.resourceBase.path) === skillsRoot)
        || (skill.path && dirname(dirname(skill.path)) === skillsRoot)
      ));
      assert.deepEqual(catalog.map(({ name }) => name).sort(), isLegal ? [...skillNames].sort() : []);
      assert.equal(Boolean(text.get('deployment:persona-prefix')?.includes('给出初步咨询意见')), isLegal);
      for (const key of sectionNames) assert.equal(text.has(`dsh-for-law:${key}`), isLegal, key);
      if (isLegal) {
        const workspace = text.get('dsh-for-law:workspace');
        for (const name of skillNames) assert.ok(workspace.includes('`' + name + '`'), name);
        const instructions = text.get('dsh-for-law:tools');
        for (const name of ['ask_user_question', 'web_search', 'web_fetch', 'policy_review_read', 'policy_review_report']) {
          assert.ok(instructions.includes('`' + name + '`'), name);
        }
      }
    } finally {
      await scope[Symbol.asyncDispose]();
    }
  }
  await checkSkillResources(ctx, signal, skillsRoot);
  if (process.env.LAW_POLICY_SMOKE_DOCX) await checkPolicyExecution(ctx, signal, process.env.LAW_POLICY_SMOKE_DOCX);
}
