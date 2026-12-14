import assert from 'node:assert/strict';
import { mkdtemp, readFile, realpath, rmdir, unlink, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { pathToFileURL } from 'node:url';
import { apply, inject, guardFor } from '../plugins/safe-trash/index.js';
import { trashTool, wrappedBashTool } from '@dsh-for-law/legal-suite/plugins/rm2trash';

test('suite exports the pinned adapter and backend directly from the submodule', () => {
  for (const [subpath, basename] of [['rm2trash', 'index.js'], ['rm2trash/fs-backend', 'fs-backend.js']]) {
    assert.equal(import.meta.resolve(`@dsh-for-law/legal-suite/plugins/${subpath}`),
      new URL(`../vendor/dsh-rm2trash/src/${basename}`, import.meta.url).href);
  }
});

test('guard accepts only the exact registered removal adapters and reviewed tools', () => {
  const global = new Map(['bash', 'mcp__playwright__browser_click', 'read', 'working_directory'].map(name => [name, { name }]));
  const safeBash = wrappedBashTool(null);
  const safeTrash = trashTool(null, 'law_trash_file');
  const registered = new Map([['bash', safeBash], ['law_trash_file', safeTrash]]);
  const agent = {};
  const guard = guardFor(global, registered);
  for (const name of ['pwsh', 'terminal_send', 'apply_patch', 'delete_file', 'move_file', 'run_code',
    'subagent', 'workflow', 'plugin_manager', 'mcp__unreviewed__delete', 'mcp__playwright__browser_run_code',
    'office_render', 'office_convert', 'office_recalculate']) {
    assert.match(guard({ name, agent, definition: { name } }), /未授权/);
  }
  for (const [name, definition] of registered) {
    assert.equal(guard({ name, agent, definition }), undefined);
    assert.match(guard({ name, agent, definition: { ...definition } }), /未授权/);
    assert.match(guard({ name, agent }), /未授权/);
    assert.match(guard({ name, definition }), /未授权/);
  }
  for (const name of ['read', 'mcp__playwright__browser_click']) {
    assert.equal(guard({ name, agent, definition: { name } }), undefined);
    assert.match(guard({ name, agent, definition: global.get(name) }), /未授权/);
  }
  assert.match(guard({ name: 'bash', agent, definition: global.get('bash') }), /未授权/);
  assert.match(guard({ name: 'read', agent, definition: safeBash }), /未授权/);
  assert.equal(guard({ name: 'working_directory', agent, definition: global.get('working_directory') }), undefined);
  assert.match(guard({ name: 'working_directory', agent, definition: { name: 'working_directory' } }), /未授权/);
});

async function suiteRows() {
  const require = createRequire(path.join(process.env.DSH_INSTALL_DIR, 'package.json'));
  const { composeEntries } = require('@deepseek-ai/dsh-app-boot');
  const { parseEntryYaml } = require('@deepseek-ai/cordis-plugin-include');
  const shipped = (name, file = 'cordis.patch.yml') => path.join(path.dirname(process.env.DSH_INSTALL_DIR), name, file);
  const layers = [shipped('dsh-base'), shipped('dsh-web-app'), shipped('dsh-web-app', 'cua.patch.yml'),
    new URL('../cordis.patch.yml', import.meta.url)];
  return composeEntries(await Promise.all(layers.map(async file => parseEntryYaml(await readFile(file, 'utf8')))));
}

async function nativeHarness(t) {
  const require = createRequire(path.join(process.env.DSH_INSTALL_DIR, 'package.json'));
  const load = id => import(pathToFileURL(require.resolve(`@deepseek-ai/${id}`)).href);
  const { Context } = await load('cordis');
  const ctx = new Context();
  const fibers = [];
  t.after(async () => { for (const fiber of fibers.toReversed()) await fiber.dispose(); });
  for (const plugin of [(await load('dsh-session-data')).SessionDataService,
    (await load('dsh-session-projection')).default, (await load('dsh-system-prompt')).default,
    (await load('dsh-tools')).ToolsService, await load('dsh-tool-registry-native')]) {
    const fiber = ctx.plugin(plugin);
    fibers.push(fiber);
    await fiber.await();
  }
  assert.deepEqual(ctx.tools.getAll(), []);
  return { ctx, require, ...await load('dsh-scope'), ...await load('dsh-tools/pipeline') };
}

test('installed DSH dispatches wrapped bash in Legal only; stock bash never executes there', {
  skip: !process.env.DSH_INSTALL_DIR,
}, async t => {
  const { ctx, require, createScope, bindScopeParent, ToolStep } = await nativeHarness(t);
  const preset = {}, law = {}, standard = {}, ptc = {};
  const scoped = createScope(ctx, preset);
  const ptcScope = createScope(ctx, ptc);
  bindScopeParent(law, preset);
  ctx.provide('ptcRuntime', {}); // Inspect only the offered root; never run a program.
  await ptcScope.ctx.plugin(require('@deepseek-ai/dsh-tool-registry-ptc')).await();
  await scoped.ctx.plugin({ apply, inject }).await();
  const calls = [];
  const inert = name => ({ name, description: 'Inert fixture', parameters: {},
    output: { schema: { type: 'string' }, render: () => [] }, async execute() { calls.push(name); return name; } });
  const stock = inert('bash');
  ctx.tools.register(stock);
  const denied = ['pwsh', 'apply_patch', 'future_global_tool', 'mcp__playwright__browser_click'];
  for (const name of [...denied, 'load_workspace_dependencies']) ctx.tools.register(inert(name));
  await scoped.ctx.plugin({ inject: ['tools'], apply(local) { local.tools.register(inert('read')); } }).await();
  async function run(name, agent, args = {}, toolStep = ToolStep.capture(ctx.tools, agent)) {
    const batch = await ctx.tools.execute({ agent, toolStep, signal: new AbortController().signal,
      calls: [{ id: 'guard-check', type: 'toolCall', name, arguments: JSON.stringify(args) }] });
    return batch.results[0].result;
  }
  try {
    assert.notEqual(ctx.tools.get('bash', law), stock);
    assert.equal(ctx.tools.get('bash', standard), stock);
    assert.equal(ctx.tools.get('law_trash_file', standard), undefined);
    assert.deepEqual(ctx.tools.getAll(ptc).map(tool => tool.name), ['run_code']);
    for (const name of denied) {
      const blocked = await run(name, law);
      assert.match(blocked.error.message, /未授权此工具/);
    }
    assert.equal((await run('read', law)).value, 'read');
    assert.equal((await run('load_workspace_dependencies', law)).value, 'load_workspace_dependencies');
    assert.match((await run('bash', law, { command: 'ls' })).error.message, /Expected rm/);
    assert.match((await run('bash', law, { command: 'rm a; uname' })).error.message, /Unsupported shell syntax/);
    // Simulate same-name tools taking precedence in a narrower scope. Neither a
    // captured step nor a new step may dispatch the replacement in Legal.
    const prior = ToolStep.capture(ctx.tools, law);
    const shadow = createScope(ctx, law);
    try {
      await shadow.ctx.plugin({ inject: ['tools'], apply(local) {
        local.tools.register(inert('bash'));
        local.tools.register(inert('law_trash_file'));
      } }).await();
      for (const name of ['bash', 'law_trash_file']) {
        assert.equal((await run(name, law, {}, prior)).isError, true);
        assert.match((await run(name, law)).error.message, /未授权此工具/);
      }
    } finally {
      await shadow.dispose();
    }
    assert.deepEqual(calls, ['read', 'load_workspace_dependencies']);
    assert.equal((await run('bash', standard)).value, 'bash');
  } finally {
    await ptcScope.dispose();
    await scoped.dispose();
  }
  assert.equal(ctx.tools.get('law_trash_file', law), undefined);
});

test('office activates the three native document tools only for the requesting Legal agent', {
  skip: !process.env.DSH_INSTALL_DIR,
}, async t => {
  const { ctx, createScope, bindScopeParent, require, ToolStep } = await nativeHarness(t);
  const legal = (await suiteRows()).find(row => row.id === 'preset-legal-workbench');
  const preset = {}, law = {}, other = {};
  const scoped = createScope(ctx, preset);
  bindScopeParent(law, preset);
  bindScopeParent(other, preset);
  ctx.provide('fs', {});
  ctx.provide('workingDirectory', {});
  ctx.provide('agents', { list: () => [] });
  try {
    for (const id of ['law-safe-trash', 'tool-document', 'present']) {
      const { name, config } = legal.config.plugins.find(row => row.id === id);
      const plugin = name.startsWith('@deepseek-ai/') ? await import(pathToFileURL(require.resolve(name)).href) : await import(name);
      await scoped.ctx.plugin(plugin, config).await();
    }
    // Stop at the real dispatch boundary: no document I/O or office runtime required.
    const dispatched = [];
    ctx.on('tools/execute', exec => {
      dispatched.push(exec.definition);
      return { isError: true, content: [{ type: 'text', text: 'End of dispatch fixture' }] };
    });
    const before = ToolStep.capture(ctx.tools, law);
    scoped.ctx.emit('tools/result', { name: 'skill', agent: law, arguments: { name: 'office' } }, { isError: false });
    const after = ToolStep.capture(ctx.tools, law);
    for (const name of ['document_render', 'document_convert', 'document_recalculate', 'present']) {
      const definition = ctx.tools.get(name, law);
      assert.ok(definition, name);
      assert.equal(after.declares(definition), true);
      assert.equal(before.declares(definition), name === 'present');
      if (name !== 'present') assert.equal(ctx.tools.get(name, other), undefined);
      await ctx.tools.execute({ agent: law, toolStep: after, signal: new AbortController().signal,
        calls: [{ id: name, type: 'toolCall', name, arguments: '{}' }] });
      assert.equal(dispatched.pop(), definition, name);
    }
  } finally {
    await scoped.dispose();
  }
});

test('legal rm and direct ctx.fs deletion both reach the macOS recycler', {
  skip: process.platform !== 'darwin' || !process.env.DSH_INSTALL_DIR || process.env.DSH_RM2TRASH_SMOKE !== '1',
}, async t => {
  const cwd = await mkdtemp(path.join(await realpath(tmpdir()), 'dsh-law-trash-smoke-'));
  const names = ['wrapped 草稿.docx', 'native 草稿.docx'].map(name => `${path.basename(cwd)} ${name}`);
  t.after(async () => {
    for (const name of names) await unlink(path.join(cwd, name)).catch(e => { if (e.code !== 'ENOENT') throw e; });
    await rmdir(cwd);
  });
  await Promise.all(names.map(name => writeFile(path.join(cwd, name), 'disposable fixture\n', { flag: 'wx' })));
  const backend = await import('@dsh-for-law/legal-suite/plugins/rm2trash/fs-backend');
  const { ctx, createScope, bindScopeParent } = await nativeHarness(t);
  const policy = { mode: 'danger-full-access', workspaceRoot: cwd };
  ctx.provide('sandboxPolicy', { defaultMode: policy.mode, resolve: () => policy });
  const provider = ctx.plugin(backend, { cwd });
  t.after(() => provider.dispose());
  await provider.await();
  const preset = {}, agent = { session: { header: { cwd } } };
  const scoped = createScope(ctx, preset);
  bindScopeParent(agent, preset);
  try {
    await scoped.ctx.plugin({ apply, inject }).await();
    const signal = new AbortController().signal;
    const tool = ctx.tools.get('bash', agent);
    assert.equal(ctx.tools.checkGuards({ name: 'bash', agent, signal, definition: tool }), undefined);
    const wrapped = path.join(cwd, names[0]);
    assert.deepEqual(await tool.execute({ command: `rm -- "${names[0]}"` }, { agent, signal }), { trashed: [wrapped], missing: [] });
    await assert.rejects(readFile(wrapped), { code: 'ENOENT' });
    const fs = ctx.get('fs');
    assert.equal(fs[backend.protectedProvider], true);
    const target = await fs.resolve(path.join(cwd, names[1]));
    assert.deepEqual(await fs.deleteFile(target, { version: (await fs.stat(target)).version }, signal), { before: 'disposable fixture\n' });
    await assert.rejects(readFile(target.targetKey), { code: 'ENOENT' });
  } finally {
    await scoped.dispose();
  }
});

test('suite composition replaces the actual base filesystem patch row and keeps Legal default', {
  skip: !process.env.DSH_INSTALL_DIR,
}, async () => {
  const require = createRequire(path.join(process.env.DSH_INSTALL_DIR, 'package.json'));
  const rows = await suiteRows();
  assert.equal(rows.filter(row => row.id === 'ui-cua').length, 1);
  assert.equal(rows.find(row => row.id === 'ui-cua').config?.enabled, undefined);
  assert(!rows.some(row => row.id === 'cua-provider-registry' || row.id === 'cua'));
  assert.equal(rows.find(row => row.id === 'speech-to-text').config.defaultProvider, 'sensevoice-local');
  assert.equal(rows.find(row => row.id === 'fs-sandbox')?.disabled, true);
  const replacement = rows.find(row => row.id === 'law-rm2trash-fs');
  assert.equal(replacement?.name, '@dsh-for-law/legal-suite/plugins/rm2trash/fs-backend');
  assert.equal(replacement.disabled, undefined);
  assert.equal(rows.find(row => row.id === 'agent-preset-registry')?.config.selectedDefault, 'legal-workbench');
  const preset = rows.find(row => row.id === 'preset-legal-workbench');
  function validatePlugins(plugins) {
    for (const row of plugins) {
      if (row.group) validatePlugins(row.config);
      else if (row.name.startsWith('@deepseek-ai/')) {
        const plugin = require(row.name);
        if (!row.config) continue;
        const schema = plugin.Config ?? plugin.default?.Config;
        for (const key of Object.keys(row.config)) assert.ok(Object.hasOwn(schema.dict, key), `${row.id}.${key}`);
        assert.doesNotThrow(() => schema(row.config), row.id);
      } else import.meta.resolve(row.name);
    }
  }
  validatePlugins(preset.config.plugins);
  assert(preset.config.plugins.some(row => row.id === 'law-safe-trash'));
  assert.equal(preset.config.plugins.find(row => row.id === 'tool-fs')?.config.applyPatch, false);
  assert(!preset.config.plugins.some(row => /dsh-tool-(?:bash|pwsh|terminal|subagent|workflow)/.test(row.name)));
  assert.equal((await import(replacement.name)).name, 'rm2trash-fs');
});
