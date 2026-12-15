import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { compileFunction } from 'node:vm';

// The shipped client is a single browser factory. Exercise its policy functions
// directly without a browser, a second implementation, or a test API in the UI.
const source = await readFile(new URL('../plugins/branding/client.js', import.meta.url), 'utf8');
const start = source.indexOf('async function readDocument(');
const end = source.indexOf('function mountDocumentPreview(', start);
assert.ok(start > 0 && end > start);
const { readDocument, saveFeedback, watchDeliveries, takeDocuments, isLegalSession } = compileFunction(
  `${source.slice(start, end)}\nreturn { readDocument, saveFeedback, watchDeliveries, takeDocuments, isLegalSession };`,
)();

const completed = (seq, kind = 'completed') => ({ type: 'turn/end', seq, data: { reason: { kind } } });
const turn = (seq, ...paths) => ({ end: { seq }, data: new Map([['deliverables', { presented: paths.map(path => ({ path })) }]]) });

function feed() {
  const listeners = new Set();
  let change = { kind: 'append', entries: [{ event: completed(8) }] };
  return {
    subscribe(callback) { listeners.add(callback); return () => listeners.delete(callback); },
    getSnapshot: () => ({ change }),
    send(kind, ...events) {
      change = { kind, entries: events.map(event => ({ event })) };
      for (const listener of listeners) listener();
    },
  };
}

test('only the legal preset is eligible, even when another session updated just now', () => {
  const state = { byId: { law: { projectionValues: { agentPreset: 'legal-workbench' } },
    other: { updatedAt: Date.now(), projectionValues: { agentPreset: 'standard' } } } };
  assert.equal(isLegalSession(state, 'law'), true);
  for (const id of ['other', 'missing']) assert.equal(isLegalSession(state, id), false);
});

test('only consume a matching live completion once, never initial history, replay or an older tail', () => {
  const events = feed(), pending = new Map();
  const stop = watchDeliveries(events, pending, 'a');
  const old = turn(8, 'confidential.pdf');
  assert.deepEqual(takeDocuments(pending, 'a', old), []);
  for (const kind of ['replace', 'prepend']) {
    events.send(kind, completed(8));
    assert.deepEqual(takeDocuments(pending, 'a', old), []);
  }
  events.send('append', completed(10));
  const current = turn(10, 'main.DOCX', 'evidence.pdf', 'evidence.pdf', 'chart.xlsx', 'demo.html', 'diagram.svg');
  assert.deepEqual(takeDocuments(pending, 'a', old), []);
  assert.deepEqual(takeDocuments(pending, 'b', current), []);
  assert.deepEqual(takeDocuments(pending, 'a', current), ['chart.xlsx', 'evidence.pdf', 'main.DOCX']);
  assert.deepEqual(takeDocuments(pending, 'a', current), []);
  events.send('append', completed(11));
  pending.get('a').received -= 60000;
  assert.deepEqual(takeDocuments(pending, 'a', turn(11, 'late.docx')), []);
  stop();
});

test('interruption, reconnection, next turn and unmount discard pending previews', () => {
  const events = feed(), pending = new Map();
  const stop = watchDeliveries(events, pending, 'a');
  events.send('append', completed(1), completed(2, 'aborted'));
  assert.equal(pending.size, 0);
  events.send('append', completed(3), { type: 'turn/start' });
  assert.equal(pending.size, 0);
  events.send('append', completed(4));
  events.send('replace', completed(4));
  assert.equal(pending.size, 0);
  events.send('append', completed(5));
  stop();
  events.send('append', completed(6));
  assert.equal(pending.size, 0);
});

const path = '/case/file.pdf';
const read = (files, signal = new AbortController().signal) => readDocument(files, 'a', path, 'application/pdf', signal);
const metadata = { absolutePath: path, version: 'v1' };
const ok = value => ({ ok: true, value: { ...metadata, ...value } });

test('read beyond the 32 MiB whole-file cap with native ranges and preserve bytes', async () => {
  const bytes = 32 * 1024 * 1024 + 1;
  let count = 0;
  const file = await read({
    async readBytes(id, name, options) {
      assert.equal(id, 'a');
      assert.equal(name, path);
      const offset = count++ * 2 * 1024 * 1024;
      assert.deepEqual(options, { range: { offset } });
      const data = new Uint8Array(Math.min(2 * 1024 * 1024, bytes - offset)).fill(count);
      return ok({ bytes, offset, data, eof: offset + data.length === bytes });
    },
    async stat() { return ok({ bytes }); },
  });
  assert.equal(count, 17);
  assert.equal(file.size, bytes);
  assert.equal(file.type, 'application/pdf');
  assert.deepEqual(await file.slice(-2).bytes(), Uint8Array.of(16, 17));
});

test('empty final range is valid; deny partial, changed, oversized and unauthorized downloads', async () => {
  const page = { offset: 0, data: new Uint8Array(), eof: true };
  const files = { readBytes: () => ok(page), stat: () => ok({}) };
  assert.equal((await read(files)).size, 0);
  for (const [part, reason] of [[{ eof: false }, /incomplete/], [{ offset: 1 }, /incomplete/],
    [{ bytes: 257 * 1024 * 1024 }, /tooLarge/], [{ bytes: 1 }, /changed/], [{ absolutePath: '/other' }, /changed/]]) {
    await assert.rejects(read({ ...files, readBytes: () => ok({ ...page, ...part }) }), reason);
  }
  await assert.rejects(read({ ...files, stat: () => ok({ version: 'v2' }) }), /changed/);
  await assert.rejects(read({ ...files, readBytes: () => ({ ok: false }) }), /unavailable/);
  const controller = new AbortController();
  await assert.rejects(read({ ...files, readBytes() { controller.abort(); return ok(page); } }, controller.signal), { name: 'AbortError' });
});

test('web request is not a saved file, cancellation is silent and unknown responses fail closed', () => {
  assert.deepEqual(['requested', 'saved', 'cancelled', 'unknown'].map(saveFeedback), ['requested', 'saved', 'idle', 'failed']);
});
