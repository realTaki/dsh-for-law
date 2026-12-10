// Test-only Host overlay. Never mount in the distributable patch.
import assert from 'node:assert/strict';
import { setTimeout } from 'node:timers/promises';

export const name = 'law-profile-smoke';
export const inject = ['agentPresets', 'systemPrompt', 'tools'];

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
  const inventory = await ctx.agentPresets.compositionInventory();
  const law = inventory.find(preset => preset.id === 'legal-workbench');
  assert(!law.broken, law.broken);
  assert.equal(law.isDefault, true);
  assert.equal((await ctx.agentPresets.resolve()).id, 'legal-workbench');
  for (const id of ['law-templates', 'law-sources', 'tool-web', 'tool-ask-user']) {
    assert.equal(law.rows.find(row => row.entryId === id)?.fiberState, 2, `${id} is not Active`);
  }
  for (const id of ['legal-workbench', 'standard']) {
    const scope = await ctx.agentPresets.acquireScope(id);
    try {
      const { sections } = await ctx.systemPrompt.assemble({ scope: scope.key });
      const text = new Map(sections.map(section => [section.name, section.text]));
      const isLegal = id === 'legal-workbench';
      assert.equal(Boolean(ctx.tools.get('law_cite_sources', scope.key)), isLegal);
      assert.equal(text.get('deployment:persona-prefix').includes('法律研究与文书辅助助手'), isLegal);
      for (const key of sectionNames) assert.equal(text.has(`dsh-for-law:${key}`), isLegal, key);
      if (isLegal) assert.match(text.get('dsh-for-law:tools'), /ask_user_question[\s\S]+web_search[\s\S]+web_fetch/);
    } finally {
      await scope[Symbol.asyncDispose]();
    }
  }
}
