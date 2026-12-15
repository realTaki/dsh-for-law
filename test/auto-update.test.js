import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { setImmediate } from 'node:timers/promises';
import test from 'node:test';
import { apply, checkForUpdate } from '../plugins/auto-update/index.js';

const name = '@dsh-for-law/legal-suite';
const repo = 'realTaki/dsh-for-law';
const api = `https://api.github.com/repos/${repo}`;
const sha = 'a'.repeat(40);
const tagSha = 'b'.repeat(40);
const nextSha = 'c'.repeat(40);
const manifestUrl = `${api}/contents/package.json?ref=${nextSha}`;
const releaseUrl = `${api}/releases/latest`;
const oldSource = `github:${repo}#${sha}`;
const oldBundle = { name, installed: true, enabled: true, availability: 'profile', version: '0.1.0', source: oldSource, update: 'git' };
const published = { tag_name: 'v0.1.1', draft: false, prerelease: false, target_commitish: 'main' };
const bundleManifest = { name, version: '0.1.1', dsh: { bundle: { patch: './cordis.patch.yml' } } };
const firstCheck = 5 * 60_000;
const interval = 6 * 60 * 60_000;

function setup({ bundle = oldBundle, release = published, manifest = bundleManifest, annotated = false, objects, status, repoStatus, token = '' } = {}) {
  const requests = [];
  const updates = [];
  let inventory = [{ ...oldBundle, name: 'other-bundle' }, bundle];
  const result = { step: 'install', result: { application: 'applied' } };
  const manager = {
    listBundles: async () => inventory,
    updateBundle: async (...args) => { updates.push(args); return result; },
  };
  const ref = `refs/tags/${release?.tag_name}`;
  const body = Buffer.from(JSON.stringify(manifest));
  const routes = new Map([
    [api, { full_name: repo }],
    [releaseUrl, release],
    [`${api}/git/ref/tags/${release?.tag_name}`, { ref, object: { type: annotated ? 'tag' : 'commit', sha: annotated ? tagSha : nextSha } }],
    [`${api}/git/tags/${tagSha}`, { sha: tagSha, object: { type: 'commit', sha: nextSha } }],
    [manifestUrl, { type: 'file', encoding: 'base64', content: body.toString('base64'), size: body.length }],
    ...(objects ?? []),
  ]);
  async function fetch(url, options) {
    options.signal.throwIfAborted();
    assert.equal(options.redirect, 'error');
    assert.equal(options.headers.Authorization, token ? `Bearer ${token}` : undefined);
    assert(routes.has(url), `Unexpected request: ${url}`);
    requests.push(url);
    const code = (url === releaseUrl ? status : url === api ? repoStatus : undefined) ?? 200;
    return { status: code, ok: code === 200, json: async () => routes.get(url) };
  }
  return {
    manager, fetch, result, requests, updates,
    check: signal => checkForUpdate(manager, { fetch, signal, token }),
    changeInventory: bundles => { inventory = bundles; },
  };
}

for (const [label, source, target, annotated, token] of [
  ['lightweight tag', oldSource, `https://github.com/${repo}`],
  ['private release with annotated tag', `git+ssh://git@github.com/${repo}.git#${sha}`, `ssh://git@github.com/${repo}`, true, 'fixture_only_token'],
  ['saved SSH shorthand', `git@github.com:realtaki/dsh-for-law.git#${sha}`, 'ssh://git@github.com/realtaki/dsh-for-law'],
]) {
  test(`updates only the suite to the pinned SHA (${label})`, async () => {
    const s = setup({ bundle: { ...oldBundle, source }, annotated, token });
    assert.deepEqual(await s.check(), { status: 'update-finished', version: '0.1.1', update: s.result });
    assert.deepEqual(s.updates, [[name, '0.1.1', { spec: `git+${target}.git#${nextSha}` }]]);
    assert.deepEqual(s.requests, [releaseUrl, `${api}/git/ref/tags/v0.1.1`, ...(annotated ? [`${api}/git/tags/${tagSha}`] : []), manifestUrl]);
  });
}

test('does not hand a submodule-only release to the GitHub HTTPS archive fetcher', async () => {
  const manifest = { ...bundleManifest, exports: { './plugins/rm2trash/fs-backend': './vendor/dsh-rm2trash/src/fs-backend.js' } };
  for (const source of [oldSource, `git+https://github.com/${repo}.git#${sha}`]) {
    const s = setup({ bundle: { ...oldBundle, source }, manifest });
    await assert.rejects(s.check(), /archives omit the required rm2trash submodule.*verified legal-suite \.tgz/);
    assert.deepEqual(s.updates, []);
  }
  const ssh = setup({ bundle: { ...oldBundle, source: `git+ssh://git@github.com/${repo}.git#${sha}` }, manifest });
  assert.equal((await ssh.check()).status, 'update-finished');
});

test('skips ineligible sources without contacting GitHub', async () => {
  for (const override of [
    { name: 'other' }, { installed: false }, { enabled: false }, { availability: 'installation' },
    { update: undefined }, { version: undefined }, { error: { code: 'operation-error' } },
    ...['link:/tmp/dsh-for-law', '0.1.0', `github:${repo}#main`, `github:${repo}#v0.1.0`, `github:${repo}#${sha.slice(0, 7)}`,
      `github:${repo}#${sha}&path:/other`, `github:fork/dsh-for-law#${sha}`, `https://github.com.evil.invalid/${repo}.git#${sha}`].map(source => ({ source })),
  ]) {
    const s = setup({ bundle: { ...oldBundle, ...override } });
    assert.deepEqual(await s.check(), { status: 'unsupported-installation' }, JSON.stringify(override));
    assert.deepEqual(s.requests, []);
    assert.deepEqual(s.updates, []);
  }
});

test('ignores missing, draft, prerelease and malformed releases', async () => {
  for (const options of [{ status: 404 }, ...[
    { draft: true }, { prerelease: true }, { tag_name: 'v0.2.0-rc.1' }, { tag_name: 'latest' }, { tag_name: 'v01.2.3' },
  ].map(patch => ({ release: { ...published, ...patch } }))]) {
    const s = setup(options);
    assert.deepEqual(await s.check(), { status: 'no-stable-release' });
    assert.deepEqual(s.requests, options.status === 404 ? [releaseUrl, api] : [releaseUrl]);
    assert.deepEqual(s.updates, []);
  }
});

test('reports an inaccessible release source rather than silently treating it as empty', async () => {
  const s = setup({ status: 404, repoStatus: 404 });
  await assert.rejects(s.check(), /not accessible .*DSH_FOR_LAW_GITHUB_TOKEN/);
  assert.deepEqual(s.requests, [releaseUrl, api]);
  assert.deepEqual(s.updates, []);
});

test('handles SemVer precedence including equal, older, numeric and prerelease versions', async () => {
  for (const version of ['0.1.1', '0.1.1+build', '0.1.10', '0.2.0']) {
    const s = setup({ bundle: { ...oldBundle, version } });
    assert.deepEqual(await s.check(), { status: 'up-to-date' });
    assert.deepEqual(s.requests, [releaseUrl]);
    assert.deepEqual(s.updates, []);
  }
  const s = setup({ bundle: { ...oldBundle, version: '0.1.1-rc.1' }, release: { ...published, tag_name: '0.1.1' } });
  assert.equal((await s.check()).status, 'update-finished');
});

test('fails closed when the tag is not a commit or the pinned manifest does not match', async () => {
  for (const patch of [{ name: 'another-package' }, { version: '0.1.2' }, { dsh: {} }]) {
    const s = setup({ manifest: { ...bundleManifest, ...patch } });
    await assert.rejects(s.check(), /manifest does not match/);
    assert.deepEqual(s.updates, []);
  }
  for (const [object, message] of [
    [{ type: 'tree', sha: nextSha }, /did not resolve/],
    [{ type: 'commit', sha: 'main' }, /did not resolve/],
    [{ type: 'commit', sha }, /installed commit/],
  ]) {
    const s = setup({ objects: [[`${api}/git/ref/tags/v0.1.1`, { ref: 'refs/tags/v0.1.1', object }]] });
    await assert.rejects(s.check(), message);
    assert.deepEqual(s.updates, []);
  }
  const s = setup({ status: 403 });
  await assert.rejects(s.check(), /HTTP 403/);
  assert.deepEqual(s.updates, []);
});

test('does not install if the suite changes or the plugin is disabled during discovery', async () => {
  const s = setup();
  const controller = new AbortController();
  const fetch = async (url, options) => {
    const response = await s.fetch(url, options);
    if (url === manifestUrl) s.changeInventory([{ ...oldBundle, enabled: false }]);
    return response;
  };
  assert.deepEqual(await checkForUpdate(s.manager, { fetch, token: '' }), { status: 'installation-changed' });
  s.changeInventory([oldBundle]);
  await assert.rejects(checkForUpdate(s.manager, {
    signal: controller.signal,
    token: '',
    fetch: async (url, options) => {
      const response = await s.fetch(url, options);
      if (url === manifestUrl) controller.abort();
      return response;
    },
  }), { name: 'AbortError' });
  assert.deepEqual(s.updates, []);
});

test('installed Cordis activates the updater and preserves the cooldown across reloads', {
  skip: !process.env.DSH_INSTALL_DIR,
}, async t => {
  const require = createRequire(join(process.env.DSH_INSTALL_DIR, 'package.json'));
  const { Context } = require('@deepseek-ai/cordis');
  const ctx = new Context();
  const list = t.mock.fn(async () => [{ ...oldBundle, source: 'file:legal-suite.tgz' }]);
  ctx.provide('pluginManager');
  ctx.set('pluginManager', { listBundles: list });
  const warn = t.mock.method(console, 'warn', () => {});
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'], now: 0 });
  const plugin = await import('../plugins/auto-update/index.js');
  const first = ctx.plugin(plugin);
  try {
    await first.await();
    t.mock.timers.tick(firstCheck);
    await setImmediate();
    assert.equal(list.mock.callCount(), 1);
    assert.match(warn.mock.calls[0].arguments[0], /\.tgz installs do not auto-update/);
  } finally {
    await first.dispose();
  }
  const second = ctx.plugin(plugin);
  try {
    await second.await();
    t.mock.timers.tick(firstCheck);
    await setImmediate();
    assert.equal(list.mock.callCount(), 1);
    t.mock.timers.tick(interval - firstCheck);
    await setImmediate();
    assert.equal(list.mock.callCount(), 2);
  } finally {
    await second.dispose();
  }
  t.mock.timers.tick(interval);
  await setImmediate();
  assert.equal(list.mock.callCount(), 2);
});

test('disposal during self-update does not cancel replacement or allow a duplicate after HMR', async t => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'], now: 0 });
  const s = setup();
  t.mock.method(globalThis, 'fetch', (url, options) => {
    // Don't couple this lifecycle test to a developer's private-repo setup.
    const { Authorization, ...headers } = options.headers;
    return s.fetch(url, { ...options, headers });
  });
  const log = t.mock.method(console, 'info', () => {});
  let unmount;
  const root = {};
  // Cordis uses a different plugin context/proxy for each mount.
  const context = () => ({ [Symbol.for('cordis.root')]: root, pluginManager: new Proxy(s.manager, {}), effect: activate => { unmount = activate(); } });
  const pending = Promise.withResolvers();
  const update = t.mock.method(s.manager, 'updateBundle', () => {
    unmount(); // DSH removed the installed bundle during replacement.
    return pending.promise;
  });
  apply(context());
  t.mock.timers.tick(firstCheck - 1);
  await setImmediate();
  assert.equal(s.requests.length, 0);
  t.mock.timers.tick(1);
  await setImmediate();
  assert.equal(update.mock.callCount(), 1);

  const reloaded = await import('../plugins/auto-update/index.js?hmr');
  reloaded.apply(context());
  t.mock.timers.tick(firstCheck);
  await setImmediate();
  assert.equal(update.mock.callCount(), 1);
  assert.equal(s.requests.length, 3);

  pending.resolve({ step: 'install', result: { application: 'restart-required' } });
  await setImmediate();
  assert.match(log.mock.calls[0].arguments[0], /restart DSH/);
  t.mock.timers.tick(interval);
  await setImmediate();
  assert.equal(update.mock.callCount(), 1);
  assert.equal(s.requests.length, 3);
  unmount();
});
