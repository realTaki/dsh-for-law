import assert from 'node:assert/strict';
import test from 'node:test';
import { apply } from '../plugins/sources/index.js';
import { apply as applyBranding } from '../plugins/branding/index.js';
import { createSourceSheet, maxCards, safeOriginalUrl, sourceProjection } from '../plugins/sources/model.js';

const id = 'a'.repeat(32);
const law = {
  kind: 'law', title: '《民法典》第1079条', publisher: '全国人大', date: '2021-01-01 施行',
  text: '夫妻一方要求离婚的……', contentType: 'excerpt', coverage: 'offline_copy',
  url: 'https://example.org/law',
};
const news = {
  kind: 'news', title: '报道标题', publisher: '示例报刊', text: '这里是一段摘要。',
  contentType: 'summary', coverage: 'original_read', url: 'https://example.org/news',
};

test('numbering follows the cited order and all links reuse one panel address', () => {
  const result = createSourceSheet({ cited: [law, news], related: [{ ...news, title: '扩展阅读', url: undefined }] }, id);
  assert.equal(result.status, 'ok');
  const target = `/dsh-law-sources-${id}.law-sources`;
  assert.deepEqual(result.links, [`[\\[1\\]](${target}#L1)`, `[\\[2\\]](${target}#L2)`]);
  assert.equal(result.panelLink, `[参考资料（2）](${target})`);
  assert.equal(createSourceSheet({ cited: [law], language: 'en' }, id).panelLink, `[Sources (1)](${target})`);
  assert.deepEqual(result.sheet.sources.cited, [law, news]);
  assert.equal(result.sheet.sources.related[0].url, undefined);
});

test('rejects malformed, empty, duplicate, or oversized sets without returning partial numbering', () => {
  for (const args of [
    {}, { cited: [] }, { cited: [law, null] }, { cited: [{ ...law, text: '   ' }] },
    { cited: [law, { ...law, coverage: 'invented' }] }, { cited: [law], related: [law] },
    { cited: Array.from({ length: maxCards + 1 }, (_, i) => ({ ...law, title: `${i}` })) },
    { cited: [{ ...law, text: '测'.repeat(601) }] },
  ]) {
    const result = createSourceSheet(args, id);
    assert.equal(result.status, 'error');
    assert.equal(result.links, undefined);
  }
  assert.equal(createSourceSheet({ cited: [law, { ...law, title: '《民法典》第1087条' }] }, id).status, 'ok');
});

test('accepts only absolute HTTP(S) originals without credentials and does not invent missing links', () => {
  for (const url of ['javascript:alert(1)', 'data:text/html,x', 'file:///a', '//a.com/', 'https://user:pass@a.com/',
    'https://a.com/\nfoo', 'https://a.com\\@b.com/', 'https://']) {
    assert.equal(safeOriginalUrl(url), undefined, url);
    assert.equal(createSourceSheet({ cited: [{ ...law, url }] }, id).status, 'error', url);
  }
  assert.equal(safeOriginalUrl('https://EXAMPLE.ORG/a?b=c#s'), 'https://example.org/a?b=c#s');
  assert.deepEqual(createSourceSheet({ cited: [{ ...law, url: undefined }] }, id).sheet.sources.cited[0].url, undefined);
});

test('the tool puts original excerpts in presentation metadata and returns compact Markdown links', async () => {
  let tool;
  apply({ tools: { register: value => { tool = value; } } });
  assert.equal(tool.name, 'law_cite_sources');
  const { signal } = new AbortController();
  const result = await tool.execute({ cited: [law, news] }, { signal });
  const output = JSON.parse(tool.output.render({}, result)[0].text);
  assert.equal(output.links.length, 2);
  assert.equal(output.sheet, undefined);
  assert.deepEqual(tool.output.presentationMeta({}, result).lawSourceSheet.sources.cited, [law, news]);
  assert.notEqual(result.sheet.id, (await tool.execute({ cited: [law] }, { signal })).sheet.id);
});

test('the suite Host entry registers the exact projection used by the client', async () => {
  let registered;
  await applyBranding({ sessionProjections: { register: async definition => { registered = definition; } } });
  assert.equal(registered, sourceProjection);
  assert.equal(registered.key, 'lawSources');
});

test('session replay restores sources; unrelated, corrupt, and failed events cannot change them', () => {
  const { apply: fold, init, wire, stateSchema } = sourceProjection;
  const { sheet } = createSourceSheet({ cited: [law] }, id);
  const event = { type: 'tool/result', data: { message: { role: 'toolResult', toolCallId: 'call' }, meta: { lawSourceSheet: sheet } } };
  const initial = init();
  const persisted = JSON.parse(JSON.stringify(event));
  const state = fold(initial, persisted);
  assert.deepEqual(state[id], { cited: [law], related: [] });
  assert.deepEqual(stateSchema.parse(state), wire.viewSchema.parse(wire.view(state)));
  assert.equal(wire.summary, false);
  assert.equal(fold(state, persisted), state);
  assert.equal(fold(initial, { ...event, type: 'assistant/message' }), initial);
  assert.equal(fold(initial, { ...event, data: { ...event.data, message: { isError: true } } }), initial);
  assert.equal(fold(initial, { ...event, data: { ...event.data, meta: { lawSourceSheet: { ...sheet, id: '__proto__' } } } }), initial);
  assert.deepEqual(init(), {});
});
