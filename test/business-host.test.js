import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { browserServerConfig } from '../plugins/browser/index.js';

const installed = { skip: !process.env.DSH_INSTALL_DIR };
const harness = () => createRequire(join(process.env.DSH_INSTALL_DIR, 'package.json'));

test('installed DSH accepts the scoped browser bridge configuration without spawning a server', installed, () => {
  const { Config } = harness()('@deepseek-ai/dsh-mcp-client');
  const config = Config(browserServerConfig());
  assert.equal(config.serverName, 'playwright');
  assert.equal(config.transport, 'stdio');
  assert.equal(config.command, process.execPath);
  assert.deepEqual(config.args, [fileURLToPath(new URL('../plugins/browser/server.js', import.meta.url))]);
  if (process.versions.electron) assert.equal(config.env.ELECTRON_RUN_AS_NODE, '1');
  assert.equal(config.failOnStartupError, false);
});

test('installed DSH scopes legal prompts, skills, tools and export command to the legal preset', installed, async t => {
  const require = harness();
  const { Context } = require('@deepseek-ai/cordis');
  const { createScope, bindScopeParent } = require('@deepseek-ai/dsh-scope');
  const { ToolStep } = require('@deepseek-ai/dsh-tools/pipeline');
  const ctx = new Context();
  const fibers = [];
  const preset = {}, legal = {}, other = {};
  const scoped = createScope(ctx, preset);
  bindScopeParent(legal, preset);
  t.after(async () => {
    await scoped.dispose();
    for (const fiber of fibers.reverse()) await fiber.dispose();
  });

  // No persistence backend, model, network, profile, or external server.
  for (const id of ['session-data-persisted', 'session-projection', 'system-prompt', 'tools',
    'tool-registry-native', 'skill', 'commands', 'fs-local', 'working-directory', 'session-store', 'session-query']) {
    const plugin = require(`@deepseek-ai/dsh-${id}`);
    const fiber = ctx.plugin(plugin.default ?? plugin);
    fibers.push(fiber);
    await fiber.await();
  }
  for (const id of ['legal-assistant', 'skills', 'consultation', 'research', 'contracts', 'documents']) {
    await scoped.ctx.plugin(await import(`../plugins/${id}/index.js`)).await();
  }

  const prompt = await ctx.systemPrompt.assemble({ scope: legal });
  const sections = ['deployment:persona-prefix', 'dsh-for-law:behavior', 'dsh-for-law:workspace',
    'dsh-for-law:tools', 'dsh-for-law:user-profile'];
  assert.deepEqual(prompt.sections.filter(s => sections.includes(s.name) && s.text.trim()).map(s => s.name), sections);
  const outside = await ctx.systemPrompt.assemble({ scope: other });
  assert(!outside.sections.some(s => s.name.startsWith('dsh-for-law:')));
  assert.equal((await ctx.skills.list({ scope: legal })).length, 7);
  const contract = await ctx.skills.get('law-contract', { scope: legal });
  assert.equal(contract.resourceBase.path, fileURLToPath(new URL('../skills/', import.meta.url)));
  assert.equal(await ctx.skills.get('law-contract', { scope: other }), undefined);
  assert.equal(ctx.commands.find(legal, 'contract-review-export')?.name, 'contract-review-export');
  assert.equal(ctx.commands.find(other, 'contract-review-export'), undefined);
  assert.deepEqual(ctx.tools.getAll(legal).map(tool => tool.name).sort(), [
    'contract_diff', 'contract_read', 'contract_review_publish', 'law_court_fees', 'law_lookup',
    'policy_review_read', 'policy_review_report',
  ]);
  assert.equal(ctx.tools.getAll(other).length, 0);
  const { results } = await ctx.tools.execute({
    agent: legal, toolStep: ToolStep.capture(ctx.tools, legal), signal: t.signal,
    calls: [{ type: 'tool-call', id: 'fee', name: 'law_court_fees', arguments: '{"propertyTotalYuan":6470000}' }],
  });
  assert.equal(results[0].result.isError, false);
  assert.equal(JSON.parse(results[0].result.content[0].text).acceptance.minFen, 3_140_000);
});
