import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { gzipSync } from 'node:zlib';
import { apply } from '../plugins/research/index.js';
import { createLocalCorpus } from '../plugins/research/local.js';
import { createLookup } from '../plugins/research/lookup.js';

const civil = { id: 'ff808081729d1efe01729d50b5c500bf', title: '中华人民共和国民法典', validity: '有效' };
const interpretation = {
  id: 'ff808181981cf0ec019831790a392ff0',
  title: '最高人民法院关于适用《中华人民共和国民法典》婚姻家庭编的解释（二）',
  validity: '有效',
};
const noNetwork = () => assert.fail('Unexpected network call');
const offlineLookup = (local = createLocalCorpus()) => createLookup({ local, search: noNetwork, fetchText: noNetwork });

async function setup(t, text, extra = []) {
  const root = await mkdtemp(join(tmpdir(), 'dsh-law-articles-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const directory = join(root, 'cache');
  const seedFile = join(root, 'seed.jsonl.gz');
  const records = [{ ...civil, sourcePath: 'civil.md', versionStatus: 'unverified', text }, ...extra];
  await writeFile(seedFile, gzipSync(records.map((record) => JSON.stringify(record)).join('\n')));
  return createLocalCorpus({ directory, seedFile });
}

test('registers exact article lookup as an optional input on the existing tool', () => {
  let tool;
  apply({ get: () => undefined, tools: { register: (definition) => { tool = definition; } } });
  assert.equal(tool.name, 'law_lookup');
  assert.deepEqual(tool.parameters.articles.items, { type: 'integer', minimum: 1 });
  assert.equal(tool.output.schema.properties.results.items.properties.article.type, 'integer');
  assert.deepEqual(tool.output.schema.required, ['status', 'online', 'results']);
});

test('finds literal article spans without mistaking a TOC, inline reference, or insertion for a requested base article', async (t) => {
  const text = [
    '目　录', '第一条　目的', '第二条……2', '第八条', '第一章 基本规定',
    '- 第一条　　本条参照本法第五条。', '', '  第八条规定的例外不适用。',
    '第二条', '第三人应当遵守本规定。', '（一）第一款事项；',
    '第三条之一　新增正文。', '- 第四条　正文。', '第十章 附则', '本行不是第四条的文字。',
  ].join('\r\n');
  const lookup = offlineLookup(await setup(t, text));
  const r = await lookup({ keyword: '《民法典》', articles: [4, 2, 8, 3, 1, 5, 2], offline: true });
  assert.equal(r.status, 'ok');
  assert.equal(r.online, 'skipped');
  assert.deepEqual(r.requestedArticles, [4, 2, 8, 3, 1, 5]);
  assert.deepEqual(r.missingArticles, [8, 3, 5]);
  assert.deepEqual(r.results.map(({ article, excerpt }) => [article, excerpt]), [
    [4, '第四条　正文。'],
    [2, '第二条\r\n第三人应当遵守本规定。\r\n（一）第一款事项；'],
    [1, '第一条　　本条参照本法第五条。\r\n\r\n  第八条规定的例外不适用。'],
  ]);
  for (const item of r.results) {
    assert.equal(item.source, 'bundled_text');
    assert.equal(item.versionStatus, 'unverified');
    assert.equal(item.sourcePath, 'civil.md');
    assert.equal(item.excerpt, text.slice(item.offset, item.offset + item.excerpt.length));
    assert.equal(item.nextOffset, undefined);
  }
});

test('recognizes conventional positional, financial, and Arabic numbers, and corroborates undelimited headings', async (t) => {
  const text = [
    '第九十八条本条不使用间隔。', '第九十九条相邻真条也没有间隔。',
    '第一百条　正式正文。', '第一百零一条：另有规定。', '第一百零九条', '下一行是正文。',
    '第１１０條\t另一条正文。', '第壹仟零捌拾肆條　另一段正文。',
  ].join('\n');
  const lookup = offlineLookup(await setup(t, text));
  const r = await lookup({ documentId: civil.id, articles: [99, 98, 100, 101, 109, 110, 1084, 10_000] });
  assert.deepEqual(r.results.map(({ article }) => article), [99, 98, 100, 101, 109, 110, 1084]);
  assert.deepEqual(r.missingArticles, [10_000]);
  assert.equal(r.results[0].excerpt, '第九十九条相邻真条也没有间隔。');
});

test('does not report duplicate markers or standalone TOC entries as exact body matches', async (t) => {
  const text = '目录\n第一条\n第二条 条目\n第三条 …… 5\n第一条　第一份正文。\n第一条　第二份正文。';
  const lookup = offlineLookup(await setup(t, text));
  const r = await lookup({ keyword: civil.title, articles: [1, 2, 3], offline: true });
  assert.equal(r.status, 'no_results');
  assert.deepEqual(r.missingArticles, [1, 2, 3]);
  assert.deepEqual(r.results, []);
  assert.deepEqual(r.checkedDocument, {
    ...civil, source: 'bundled_text', sourcePath: 'civil.md', versionStatus: 'unverified',
  });
});

test('prefers the reported effective title alias to a historical same-spelling record', async (t) => {
  const historical = {
    id: '0123456789abcdef0123456789abcdef', title: '民法典', status: '已修改', versionStatus: 'historical',
    text: '第一条　历史版本。', sourcePath: 'old.md',
  };
  const lookup = offlineLookup(await setup(t, '第一条　有效版本。', [historical]));
  const byTitle = await lookup({ keyword: '民法典', offline: true, articles: [1] });
  assert.equal(byTitle.results[0].id, civil.id);
  assert.equal(byTitle.results[0].validity, '有效');
  const byId = await lookup({ documentId: historical.id, articles: [1] });
  assert.equal(byId.results[0].excerpt, historical.text);
  assert.equal(byId.results[0].versionStatus, 'historical');
});

test('uses title-only online search and prefers exact live title while never mixing versions', async (t) => {
  const local = await setup(t, '第一条　种子正文。\n第二条　种子中有本条。');
  const official = '第一条　官方正文。\n第三条　其他官方文字。';
  const calls = [];
  const lookup = createLookup({
    local,
    search: async (title) => { calls.push(title); return { status: 'ok', results: [interpretation, civil] }; },
    fetchText: async ({ id }) => { assert.equal(id, civil.id); return { text: official }; },
  });
  const live = await lookup({ keyword: '《中华人民共和国民法典》', articles: [1, 2], focus: '不发送的内部短语' });
  assert.deepEqual(calls, [civil.title]);
  assert.equal(live.online, 'ok');
  assert.equal(live.cacheUpdated, true);
  assert.deepEqual(live.missingArticles, [2]);
  assert.deepEqual(live.results.map(({ source, excerpt }) => [source, excerpt]), [['official_live', '第一条　官方正文。']]);
  const fallback = createLookup({ local, search: async () => ({ status: 'unavailable' }), fetchText: noNetwork });
  const cached = await fallback({ keyword: '民法典', articles: [1, 2] });
  assert.equal(cached.online, 'unavailable');
  assert.equal(cached.results[0].source, 'official_cache');
  assert.ok(cached.results[0].fetchedAt);
  assert.deepEqual(cached.missingArticles, [2]);
  const fuzzy = await offlineLookup(local)({ keyword: '官方正文', articles: [1], offline: true });
  assert.equal(fuzzy.status, 'no_results');
  assert.deepEqual(fuzzy.results, []);
});

test('declines invalid article arguments and reports document unavailability independently', async (t) => {
  const local = await setup(t, '第一条　打破下列空间约束不影响本测试。');
  const lookup = offlineLookup(local);
  for (const args of [
    { articles: [] }, { articles: null }, { articles: [0] }, { articles: [-1] }, { articles: ['1'] },
    { articles: [1.5] }, { articles: [Number.MAX_SAFE_INTEGER + 1] }, { articles: Array(11).fill(1) },
    { articles: [1], offset: 0 },
  ]) assert.deepEqual(await lookup({ keyword: civil.title, ...args }), { status: 'invalid_query', online: 'skipped', results: [] });
  const broken = offlineLookup(createLocalCorpus({ seedFile: '/nonexistent-dsh-law-test.jsonl.gz' }));
  assert.deepEqual(await broken({ keyword: civil.title, offline: true, articles: [1] }), {
    status: 'unavailable', online: 'skipped', results: [], requestedArticles: [1], missingArticles: [1],
  });
});

test('bounds long article excerpts and exposes the exact continuation boundary', async (t) => {
  const provision = '第一条　' + '正文。'.repeat(1200);
  const lookup = offlineLookup(await setup(t, `${provision}\n第二条　后续文字。`));
  const r = await lookup({ documentId: civil.id, articles: [1] });
  assert.deepEqual(r.missingArticles, []);
  assert.equal(r.results[0].excerpt, provision.slice(0, 3200));
  assert.equal(r.results[0].nextOffset, 3200);
  assert.equal(r.results[0].articleEndOffset, provision.length);
});

test('extracts real bundled Civil Code and Marriage and Family Interpretation (II) articles offline', async () => {
  const lookup = offlineLookup();
  const code = await lookup({ keyword: '民法典', articles: [1079, 1084, 1260, 2000], offline: true });
  assert.deepEqual(code.missingArticles, [2000]);
  assert.deepEqual(code.results.map(({ article, id, source }) => [article, id, source]),
    [1079, 1084, 1260].map((article) => [article, civil.id, 'bundled_text']));
  assert.match(code.results[0].excerpt, /^第一千零七十九条\s+夫妻一方要求离婚/u);
  assert.match(code.results[0].excerpt, /应当准予离婚。$/u);
  assert.match(code.results[1].excerpt, /^第一千零八十四条\s+父母与子女间/u);
  assert.doesNotMatch(code.results[1].excerpt, /第一千零八十五条/u);
  assert.match(code.results[2].excerpt, /^第一千二百六十条\s+本法自2021年1月1日起施行/u);

  const judicial = await lookup({ keyword: interpretation.title, articles: [4, 13, 1084], offline: true });
  assert.deepEqual(judicial.missingArticles, [1084]);
  assert.ok(judicial.results.every(({ id, source }) => id === interpretation.id && source === 'bundled_text'));
  assert.match(judicial.results[0].excerpt, /^第四条\s+双方均无配偶/u);
  assert.match(judicial.results[0].excerpt, /（二）共同出资/u);
  assert.match(judicial.results[1].excerpt, /^第十三条\s+夫妻分居期间/u);
  assert.match(judicial.results[1].excerpt, /民法典第一千零八十四条/u);
});
