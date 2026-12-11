import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { lstat, mkdtemp, readFile, realpath, writeFile, mkdir, rmdir, symlink, link, unlink } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { pathToFileURL } from 'node:url';
import { apply, inject, guardFor, trashTool } from '../plugins/safe-trash/index.js';
import { inspectTarget, targetPath } from '../plugins/safe-trash/target.js';
import { prepareTrash, performTrash, supportsTrash } from '../plugins/safe-trash/native.js';

const root = process.platform === 'win32' ? 'C:\\Matter' : '/Matter';
const absolute = path.join(root, '草稿 `[1]`.txt');
const success = { stdout: 'RECYCLED\n', stderr: '' };

function harness({ reply, identities = ['original', 'original'], mode = 'danger-full-access',
  provider = true, native = async () => success, supported = () => true } = {}) {
  const controller = new AbortController();
  const agent = { session: { header: { cwd: root } } };
  let asks = 0, calls = 0, inspected = 0;
  const tool = trashTool({ get(service) {
    if (service === 'sandboxPolicy') return { resolve: () => ({ workspaceRoot: root, mode }) };
    if (service === 'userQuestions' && provider) return { async ask(request) {
      ++asks;
      assert.equal(request.agent, agent);
      const [q] = request.questions;
      assert.ok(q.detail.includes(absolute));
      assert.equal(q.intent.approve, '移到系统回收站');
      const answer = { id: q.id, selected: [q.intent.approve] };
      return reply ? reply(answer, controller) : { answers: [answer] };
    } };
  } }, {
    supported,
    inspect: async (dir, candidate) => {
      assert.equal(dir, root);
      assert.equal(path.resolve(dir, candidate), absolute);
      return { absolute, identity: identities[inspected++] };
    },
    prepare: async name => {
      assert.equal(name, absolute);
      return async () => { ++calls; return native(); };
    },
  });
  return { execute: args => tool.execute({ path: path.basename(absolute), ...args }, { agent, signal: controller.signal }),
    counts: () => [asks, inspected, calls] };
}

test('exact positive human selection commits once after revalidation', async () => {
  const h = harness();
  assert.deepEqual(await h.execute(), { status: 'trashed', path: absolute });
  assert.deepEqual(h.counts(), [1, 2, 1]);
});

test('refusal, skip, custom text, mismatched answer, and model flag cannot authorize trash', async () => {
  for (const adapt of [
    a => ({ ...a, selected: ['保留文件'] }), a => ({ ...a, selected: [] }),
    a => ({ ...a, custom: '移到系统回收站' }), a => ({ ...a, id: 'previous-question' }),
    a => ({ ...a, selected: [...a.selected, '保留文件'] }),
  ]) {
    const h = harness({ reply: a => ({ answers: [adapt(a)] }) });
    assert.equal((await h.execute({ confirmed: true })).status, 'not_confirmed');
    assert.deepEqual(h.counts(), [1, 1, 0]);
  }
});

test('disconnected, cancelled, stale identity, read-only, and unsupported calls do not move', async () => {
  const matrix = [
    [{ reply: () => { throw new Error('no answerer'); } }, /未取得交互确认/],
    [{ reply: (a, controller) => { controller.abort(); return { answers: [a] }; } }, null],
    [{ identities: ['original', 'replacement'] }, /已变更/],
    [{ mode: 'read-only' }, /只读/],
    [{ mode: 'workspace-write' }, /仅允许写入工作区/],
    [{ provider: false }, /无法请求用户确认/],
    [{ supported: () => false }, /此平台/],
  ];
  for (const [options, expected] of matrix) {
    const h = harness(options);
    if (expected) await assert.rejects(h.execute(), expected);
    else assert.equal((await h.execute()).status, 'not_confirmed');
    assert.equal(h.counts()[2], 0);
  }
});

test('native failure or malformed receipt fails without retry or fallback', async () => {
  for (const native of [async () => { throw new Error('denied'); }, async () => ({}),
    async () => ({ ...success, stdout: 'RECYCLED\n\n' }), async () => ({ ...success, stderr: 'unexpected' })]) {
    const h = harness({ native });
    await assert.rejects(h.execute(), /未能确认系统回收成功/);
    assert.deepEqual(h.counts(), [1, 2, 1]);
  }
});

test('single literal file only; rejects escape and Windows aliases/streams/UNC', () => {
  assert.equal(targetPath('/Matter', 'dir/草稿 [1].txt', 'darwin').absolute, '/Matter/dir/草稿 [1].txt');
  for (const candidate of ['../outside', './x', '/Matter-sibling/file', '/Matter', 'a/*', 'a\u202eb',
    'path\ncontinued', 'a//b', 'a/', 'a/.Trash/file', '/Matter/sub/../ok']) {
    assert.throws(() => targetPath('/Matter', candidate, 'darwin'));
  }
  for (const candidate of ['D:\\out.txt', '\\rooted.txt', 'C:drive-relative.txt', '\\\\server\\share\\x',
    '\\\\?\\C:\\Matter\\x', 'data.txt:stream', 'CON.txt', 'trailing. ', '$Recycle.Bin\\x']) {
    assert.throws(() => targetPath('C:\\Matter', candidate, 'win32'));
  }
  assert.equal(targetPath('C:\\Matter', 'sub\\草稿.txt', 'win32').absolute, 'C:\\Matter\\sub\\草稿.txt');
});

test('physical inspection refuses directories, hard links, and symlinked paths', async t => {
  const dir = await mkdtemp(path.join(await realpath(tmpdir()), 'dsh-law-trash-unit-'));
  const file = path.join(dir, 'file.txt');
  const folder = path.join(dir, 'folder');
  const hard = path.join(dir, 'hard.txt');
  const alias = path.join(dir, 'alias');
  t.after(async () => {
    await unlink(file);
    await unlink(hard);
    if (process.platform !== 'win32') await unlink(alias);
    await rmdir(folder);
    await rmdir(dir);
  });
  await writeFile(file, 'fixture', { flag: 'wx' });
  await mkdir(folder);
  assert.equal((await inspectTarget(dir, 'file.txt')).absolute, file);
  await assert.rejects(inspectTarget(dir, 'folder'));
  await link(file, hard);
  await assert.rejects(inspectTarget(dir, 'file.txt'));
  if (process.platform !== 'win32') {
    await symlink(folder, alias);
    await assert.rejects(inspectTarget(dir, 'alias/anything'));
  }
});

test('preset guard blocks commands, patch removals, and unreviewed or spoofed MCP', () => {
  const global = new Map([['mcp__playwright__browser_click', {}], ['read', {}]]);
  const scoped = new Map([['mcp__playwright__browser_click', {}], ['read', {}], ['law_trash_file', {}]]);
  const agent = {};
  const guard = guardFor({ get: (name, requester) => (requester && scoped.get(name)) || global.get(name) });
  for (const name of ['bash', 'pwsh', 'terminal_send', 'apply_patch', 'delete_file', 'move_file', 'run_code',
    'subagent', 'workflow', 'plugin_manager', 'mcp__unreviewed__delete', 'mcp__playwright__browser_run_code']) {
    assert.match(guard({ name, agent }), /未授权/);
  }
  for (const name of ['read', 'law_trash_file', 'working_directory', 'mcp__playwright__browser_click']) {
    assert.equal(guard({ name, agent }), undefined);
  }
  scoped.delete('mcp__playwright__browser_click');
  assert.match(guard({ name: 'mcp__playwright__browser_click', agent }), /未授权/);
});

test('installed DSH applies the inherited preset guard and keeps it out of other scopes', {
  skip: !process.env.DSH_INSTALL_DIR,
}, async () => {
  const require = createRequire(path.join(process.env.DSH_INSTALL_DIR, 'package.json'));
  const load = id => import(pathToFileURL(require.resolve(`@deepseek-ai/${id}`)).href);
  const { Context } = await load('cordis');
  const { ToolsService } = await load('dsh-tools');
  const { ToolExecutionPipeline } = await import(pathToFileURL(require.resolve('@deepseek-ai/dsh-tools/pipeline')).href);
  const { createScope, bindScopeParent } = await load('dsh-scope');
  const { default: SystemPrompt } = await load('dsh-system-prompt');
  const ctx = new Context();
  await ctx.plugin(SystemPrompt).await();
  await ctx.plugin(ToolsService).await();
  const preset = {}, law = {}, unrelated = {};
  const scoped = createScope(ctx, preset);
  bindScopeParent(law, preset);
  await scoped.ctx.plugin({ apply, inject }).await();
  const inert = name => ({ ...trashTool(ctx), name, async execute() { throw Error('Inert fixture'); } });
  ctx.tools.register(inert('future_global_tool'));
  ctx.tools.register(inert('mcp__playwright__browser_click'));
  await scoped.ctx.plugin({ inject: ['tools'], apply(local) { local.tools.register(inert('read')); } }).await();
  const check = (name, agent) => ctx.tools.checkGuards({ name, agent });
  assert.ok(check('future_global_tool', law));
  assert.ok(check('mcp__playwright__browser_click', law));
  assert.equal(check('future_global_tool', unrelated), undefined);
  assert.equal(check('read', law), undefined);
  assert.equal(check('law_trash_file', law), undefined);
  assert.equal(ctx.tools.get('law_trash_file', unrelated), undefined);
  const pipeline = new ToolExecutionPipeline(ctx);
  const prepare = (name, agent) => pipeline.prepare({ callId: 'test-guard', name, arguments: {}, agent,
    signal: new AbortController().signal });
  const blocked = await prepare('future_global_tool', law);
  assert.equal(blocked.kind, 'post-result');
  assert.match(blocked.result.error.message, /未授权此工具/);
  assert.equal((await prepare('read', law)).kind, 'dispatch');
  assert.equal((await prepare('future_global_tool', unrelated)).kind, 'dispatch');
  await scoped.dispose();
  assert.equal(ctx.tools.get('law_trash_file', law), undefined);
});

test('Windows recycle is opt-in for isolated native validation; other platforms fail closed', () => {
  assert.equal(supportsTrash('darwin', ''), true);
  assert.equal(supportsTrash('win32', ''), false);
  assert.equal(supportsTrash('win32', '1'), true);
  assert.equal(supportsTrash('linux', '1'), false);
});

test('Windows compiler input is pinned and bundled; policy row retains no patch tool', async () => {
  const text = file => readFile(new URL(file, import.meta.url), 'utf8');
  const native = await text('../plugins/safe-trash/native.js');
  const script = await text('../plugins/safe-trash/windows-recycle.ps1');
  const sha = createHash('sha256').update(script).digest('hex');
  assert.ok(native.includes(sha));
  assert.match(script, /flags & RecycleIfPossible/);
  assert.match(script, /created == IntPtr.Zero/);
  assert.doesNotMatch(script, /Remove-Item|System\.IO\.File\.Delete/);
  const manifest = JSON.parse(await text('../package.json'));
  assert.ok(manifest.files.includes('plugins'));
  const patch = (await text('../cordis.patch.yml')).split('    - id: preset-legal-workbench\n')[1];
  assert.match(patch, /id: law-safe-trash/);
  assert.match(patch, /applyPatch: false/);
  assert.doesNotMatch(patch, /dsh-tool-(?:bash|pwsh|terminal|subagent|workflow)/);
});

test('macOS native trash smoke: disposable fixture only', {
  skip: process.platform !== 'darwin' || process.env.DSH_LAW_TRASH_SMOKE !== '1',
}, async () => {
  const dir = await mkdtemp(path.join(await realpath(tmpdir()), 'dsh-law-trash-smoke-'));
  const fixture = path.join(dir, `${path.basename(dir)}-证据草稿 [测试] \`-.txt`);
  await writeFile(fixture, 'NON-CLIENT TEST FIXTURE', { flag: 'wx' });
  const selected = await inspectTarget(dir, fixture);
  assert.equal(selected.absolute, fixture);
  assert.match(selected.absolute, /\/dsh-law-trash-smoke-[^/]+\/dsh-law-trash-smoke-[^/]+-证据草稿/);
  await performTrash(await prepareTrash(selected.absolute));
  await assert.rejects(lstat(fixture), { code: 'ENOENT' });
  await rmdir(dir);
});
