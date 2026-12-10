// Test-only Host overlay. Never mount in the distributable patch.
import assert from 'node:assert/strict';
import { setTimeout } from 'node:timers/promises';

export const name = 'law-profile-smoke';
export const inject = ['agentPresets', 'systemPrompt', 'skills', 'tools', 'permissionPresets'];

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
  for (const id of ['law-templates', 'law-skills', 'law-research', 'law-sources', 'law-consultation', 'law-contracts', 'law-browser', 'tool-web', 'tool-ask-user']) {
    assert.equal(law.rows.find(row => row.entryId === id)?.fiberState, 2, `${id} is not Active`);
  }
  for (const id of ['legal-workbench', 'standard']) {
    const scope = await ctx.agentPresets.acquireScope(id);
    try {
      const { sections } = await ctx.systemPrompt.assemble({ scope: scope.key });
      const text = new Map(sections.map(section => [section.name, section.text]));
      const isLegal = id === 'legal-workbench';
      assert.equal(Boolean(ctx.tools.get('contract_diff', scope.key)), isLegal);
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
      const research = await ctx.skills.get('law-research', { scope: scope.key });
      assert.equal(Boolean(research), isLegal);
      if (research) {
        for (const flow of ['legal-article-retrieval', 'case-retrieval', 'similar-case-search-compare', 'legal-fact-checker']) {
          assert.ok(research.content.includes(`(workflows/${flow}.md)`));
        }
        assert.match(research.content, /默认不启用商业数据库/);
        assert.ok(research.content.includes('(references/data-sources.md)'));
      }
      for (const name of [
        'law-data-sources', 'law-consultation', 'law-family-consultation', 'law-similar-case-analysis', 'law-contract-review',
        'law-template-review', 'law-supplemental-agreement-review', 'law-policy-review', 'law-legal-opinion',
      ]) {
        assert.equal(Boolean(await ctx.skills.get(name, { scope: scope.key })), isLegal, name);
      }
      const drafting = await ctx.skills.get('cn-document-drafting', { scope: scope.key });
      assert.equal(Boolean(drafting), isLegal);
      if (drafting) assert.match(drafting.content, /\(CATALOG\.md\)/);
      const contractReview = await ctx.skills.get('law-contract-version-review', { scope: scope.key });
      assert.equal(Boolean(contractReview), isLegal);
      if (isLegal) assert.match(contractReview.content, /尚待补齐/);
      assert.equal(Boolean(text.get('deployment:persona-prefix')?.includes('给出初步咨询意见')), isLegal);
      if (isLegal) assert.match(text.get('dsh-for-law:workspace'), /law-consultation[\s\S]+law-family-consultation/);
      for (const key of sectionNames) assert.equal(text.has(`dsh-for-law:${key}`), isLegal, key);
      if (isLegal) assert.match(text.get('dsh-for-law:tools'), /ask_user_question[\s\S]+web_search[\s\S]+web_fetch/);
    } finally {
      await scope[Symbol.asyncDispose]();
    }
  }
}
