import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile, readdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';
import { test } from 'node:test';
import { createLocalCorpus } from '../plugins/research/local.js';
import { createLookup } from '../plugins/research/lookup.js';

const hit = { id: 'ff808081729d1efe01729d50b5c500bf', title: '中华人民共和国民法典', validity: '有效' };
const historical = { id: '0123456789abcdef0123456789abcdef', title: '旧法', versionStatus: 'historical', status: '已废止' };
const seed = [
  { ...hit, text: '本地民法典原文。第四条 离线。', sourcePath: 'content/法律/civil.md' },
  { ...historical, text: '旧法正文：共同内容。', sourcePath: 'content/法律/old.md' },
];
const noNetwork = () => { assert.fail('Unexpected network call'); };

async function prepare(t) {
  const root = await mkdtemp(join(tmpdir(), 'dsh-law-lookup-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const seedFile = join(root, 'laws.jsonl.gz');
  const directory = join(root, 'cache');
  await writeFile(seedFile, gzipSync(seed.map(record => JSON.stringify(record)).join('\n')));
  return { seedFile, directory, local: createLocalCorpus({ directory, seedFile }) };
}

const found = async () => ({ status: 'ok', results: [hit] });

test('finds live body, writes full text, and falls back to the same persisted version', async (t) => {
  const opts = await prepare(t);
  const text = '第一条 官方正文。'.repeat(500) + '最终条款。';
  let sent;
  const online = createLookup({
    local: opts.local,
    search: async (keyword) => { sent = keyword; return found(); },
    fetchText: async () => ({ text }),
  });
  const result = await online({ keyword: `《${hit.title}》`, focus: '内部定位短语' });
  assert.equal(sent, hit.title);
  assert.equal(result.online, 'ok');
  assert.equal(result.results[0].source, 'official_live');
  assert.equal(result.cacheUpdated, true);
  assert.equal(result.results[0].nextOffset, 3200);
  assert.deepEqual(await readdir(opts.directory), [`${hit.id}.json`]);

  const fallback = createLookup({
    local: createLocalCorpus(opts), search: async () => ({ status: 'unavailable' }), fetchText: noNetwork,
  });
  const cached = await fallback({ keyword: hit.title });
  assert.equal(cached.online, 'unavailable');
  assert.deepEqual(cached.results.map(r => r.source), ['official_cache']);
  assert.ok(cached.results[0].fetchedAt);
  const next = await fallback({ documentId: hit.id, offset: result.results[0].nextOffset });
  assert.equal(next.online, 'skipped');
  assert.equal(next.results[0].excerpt, text.slice(3200, 6400));
});

test('does not overwrite saved text when there is only metadata', async (t) => {
  const { local } = await prepare(t);
  assert.ok(await local.save(hit, '此前同步过的正文。'));
  const lookup = createLookup({ local, search: found, fetchText: async () => null });
  const result = await lookup({ keyword: hit.title });
  assert.equal(result.online, 'text_unavailable');
  assert.equal(result.results[0].excerpt, '此前同步过的正文。');
});

test('falls back to the bundled seed for no official match or explicit offline', async (t) => {
  const { local } = await prepare(t);
  let calls = 0;
  const lookup = createLookup({
    local, search: async () => { calls++; return { status: 'no_results' }; }, fetchText: noNetwork,
  });
  const fallback = await lookup({ keyword: hit.title });
  assert.equal(fallback.online, 'no_results');
  assert.equal(fallback.results[0].sourcePath, seed[0].sourcePath);
  const offline = await lookup({ keyword: '共同内容', offline: true });
  assert.equal(offline.online, 'skipped');
  assert.equal(calls, 1);
  assert.equal(offline.results[0].source, 'bundled_text');
  assert.equal(offline.results[0].versionStatus, 'historical');
  assert.equal(offline.results[0].validity, '已废止');
});

test('does not download unrelated fuzzy results or make requests after an abort', async (t) => {
  const { local } = await prepare(t);
  let calls = 0;
  const lookup = createLookup({ local, search: async () => { calls++; return found(); }, fetchText: noNetwork });
  assert.equal((await lookup({ keyword: '没有匹配的标题' })).status, 'no_results');
  assert.equal((await lookup({ keyword: hit.title }, AbortSignal.abort())).status, 'aborted');
  assert.equal(calls, 1);
});

test('reports a broken corpus as unavailable rather than an empty result', async (t) => {
  const opts = await prepare(t);
  const local = createLocalCorpus({ seedFile: join(opts.directory, 'missing.gz') });
  const lookup = createLookup({ local, search: noNetwork, fetchText: noNetwork });
  assert.deepEqual(await lookup({ keyword: hit.title, offline: true }), { status: 'unavailable', online: 'skipped', results: [] });
});
