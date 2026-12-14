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
  const global = new Map([['bash', {}], ['mcp__playwright__browser_click', {}], ['read', {}]]);
  const safeBash = wrappedBashTool(null);
  const safeTrash = trashTool(null, 'law_trash_file');
  const registered = new Map([['bash', safeBash], ['law_trash_file', safeTrash]]);
  const scoped = new Map([...registered, ['mcp__playwright__browser_click', {}], ['read', {}]]);
  const agent = {};
  const guard = guardFor({ get: (name, requester) => (requester && scoped.get(name)) || global.get(name) }, registered);
  for (const name of ['pwsh', 'terminal_send', 'apply_patch', 'delete_file', 'move_file', 'run_code',
    'subagent', 'workflow', 'plugin_manager', 'mcp__unreviewed__delete', 'mcp__playwright__browser_run_code']) {
    assert.match(guard({ name, agent }), /未授权/);
  }
  for (const name of ['bash', 'read', 'law_trash_file', 'working_directory', 'mcp__playwright__browser_click']) {
    assert.equal(guard({ name, agent }), undefined);
  }
  scoped.delete('mcp__playwright__browser_click');
  scoped.set('bash', {});
  assert.match(guard({ name: 'mcp__playwright__browser_click', agent }), /未授权/);
  assert.match(guard({ name: 'bash', agent }), /未授权/);
  scoped.delete('bash');
  assert.match(guard({ name: 'bash', agent }), /未授权/);
});

test('installed DSH dispatches wrapped bash in Legal only; stock bash never executes there', {
  skip: !process.env.DSH_INSTALL_DIR,
}, async () => {
  const require = createRequire(path.join(process.env.DSH_INSTALL_DIR, 'package.json'));
  const load = id => import(pathToFileURL(require.resolve(`@deepseek-ai/${id}`)).href);
  const { Context } = await load('cordis');
  const { ToolsService } = await load('dsh-tools');
  const { ToolExecutionPipeline } = await load('dsh-tools/pipeline');
  const { createScope, bindScopeParent } = await load('dsh-scope');
  const { default: SystemPrompt } = await load('dsh-system-prompt');
  const ctx = new Context();
  await ctx.plugin(SystemPrompt).await();
  await ctx.plugin(ToolsService).await();
  const preset = {}, law = {}, standard = {}, ptc = {};
  const scoped = createScope(ctx, preset);
  bindScopeParent(law, preset);
  await scoped.ctx.plugin({ apply, inject }).await();
  const inert = name => ({ ...trashTool(ctx), name, async execute() { throw Error('Inert fixture'); } });
  const stock = { ...wrappedBashTool(ctx), async execute() { throw Error('Stock bash must not run in Legal'); } };
  ctx.tools.register(stock);
  for (const name of ['pwsh', 'apply_patch', 'future_global_tool', 'mcp__playwright__browser_click']) ctx.tools.register(inert(name));
  await scoped.ctx.plugin({ inject: ['tools'], apply(local) { local.tools.register(inert('read')); } }).await();
  try {
    assert.notEqual(ctx.tools.get('bash', law), stock);
    assert.equal(ctx.tools.get('bash', standard), stock);
    assert.equal(ctx.tools.get('bash', ptc), stock);
    assert.equal(ctx.tools.get('law_trash_file', standard), undefined);
    assert.equal(ctx.tools.get('law_trash_file', ptc), undefined);
    const pipeline = new ToolExecutionPipeline(ctx);
    const prepare = (name, agent, args = {}) => pipeline.prepare({ callId: 'test-guard', name, arguments: args, agent,
      signal: new AbortController().signal });
    for (const name of ['pwsh', 'apply_patch', 'future_global_tool', 'mcp__playwright__browser_click']) {
      const blocked = await prepare(name, law);
      assert.equal(blocked.kind, 'post-result');
      assert.match(blocked.result.error.message, /未授权此工具/);
    }
    assert.equal((await prepare('read', law, { path: 'test' })).kind, 'dispatch');
    assert.equal((await prepare('bash', law, { command: 'rm fixture' })).kind, 'dispatch');
    assert.equal((await prepare('bash', standard, { command: 'ls' })).kind, 'dispatch');
    assert.equal((await prepare('bash', ptc, { command: 'ls' })).kind, 'dispatch');
    await assert.rejects(ctx.tools.get('bash', law).execute({ command: 'ls' }, {}), /Expected rm/);
    await assert.rejects(ctx.tools.get('bash', law).execute({ command: 'rm a; uname' }, {}), /Unsupported shell syntax/);
  } finally {
    await scoped.dispose();
  }
  assert.equal(ctx.tools.get('law_trash_file', law), undefined);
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
  const require = backend.harnessRequire();
  const load = id => import(pathToFileURL(require.resolve(`@deepseek-ai/${id}`)).href);
  const [{ Context }, { ToolsService }, { createScope, bindScopeParent }, { default: SystemPrompt }] = await Promise.all([
    load('cordis'), load('dsh-tools'), load('dsh-scope'), load('dsh-system-prompt'),
  ]);
  const ctx = new Context();
  const policy = { mode: 'danger-full-access', workspaceRoot: cwd };
  ctx.provide('sandboxPolicy', { defaultMode: policy.mode, resolve: () => policy });
  const rootFibers = [ctx.plugin(backend, { cwd }), ctx.plugin(SystemPrompt), ctx.plugin(ToolsService)];
  t.after(async () => { for (const fiber of rootFibers.toReversed()) await fiber.dispose(); });
  await Promise.all(rootFibers.map(fiber => fiber.await()));
  const preset = {}, agent = { session: { header: { cwd } } };
  const scoped = createScope(ctx, preset);
  bindScopeParent(agent, preset);
  try {
    await scoped.ctx.plugin({ apply, inject }).await();
    const signal = new AbortController().signal;
    const tool = ctx.tools.get('bash', agent);
    assert.equal(await ctx.tools.checkGuards({ name: 'bash', agent, signal }), undefined);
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
  const boot = require.resolve('@deepseek-ai/dsh-app-boot');
  const { composeEntries } = await import(pathToFileURL(boot).href);
  const yaml = createRequire(boot)('js-yaml');
  // The base and suite YAML contain inert !!js loader expressions.
  const schema = yaml.DEFAULT_SCHEMA.extend(new yaml.Type('tag:yaml.org,2002:js', { kind: 'scalar', construct: __jsExpr => ({ __jsExpr }) }));
  const shipped = name => path.join(path.dirname(process.env.DSH_INSTALL_DIR), name, 'cordis.patch.yml');
  const parse = async file => yaml.load(await readFile(file, 'utf8'), { schema });
  const rows = composeEntries([await parse(shipped('dsh-base')), await parse(shipped('dsh-web-app')),
    await parse(new URL('../cordis.patch.yml', import.meta.url))]);
  assert.equal(rows.find(row => row.id === 'fs-sandbox')?.disabled, true);
  const replacement = rows.find(row => row.id === 'law-rm2trash-fs');
  assert.equal(replacement?.name, '@dsh-for-law/legal-suite/plugins/rm2trash/fs-backend');
  assert.equal(replacement.disabled, undefined);
  assert.equal(rows.find(row => row.id === 'agent-preset-registry')?.config.selectedDefault, 'legal-workbench');
  const preset = rows.find(row => row.id === 'preset-legal-workbench');
  assert(preset.config.plugins.some(row => row.id === 'law-safe-trash'));
  assert.equal(preset.config.plugins.find(row => row.id === 'tool-fs')?.config.applyPatch, false);
  assert(!preset.config.plugins.some(row => /dsh-tool-(?:bash|pwsh|terminal|subagent|workflow)/.test(row.name)));
  assert.equal((await import(replacement.name)).name, 'rm2trash-fs');
});
