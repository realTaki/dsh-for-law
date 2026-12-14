import assert from 'node:assert/strict';
import test from 'node:test';
import { apply, inject } from '../plugins/prompt-optimize/index.js';

const SESSION_ID = 'session-testing';
const URL = 'http://localhost/api/law-question-optimize';
const text = text => ({ type: 'text', text });
const end = (turn, kind = 'completed') => ({ type: 'turn/end', data: { turn, reason: { kind } } });
const user = (content, kind = 'user') => ({
  type: 'user/message', surfaceOp: 'append', data: { role: 'user', source: { kind }, content },
});
const assistant = (turn, content) => ({
  type: 'assistant/message', surfaceOp: 'append', data: { turn, message: { role: 'assistant', source: { kind: 'model' }, content } },
});
const stop = { type: 'finish', reason: { kind: 'stop' } };
const answer = question => [
  { type: 'block-end', index: 0, block: text(JSON.stringify({ question })) },
  stop,
];

function harness({
  events = [], header = {}, selection, fallback = { provider: 'default', model: 'default-model' },
  info = { reasoning: { efforts: [{ id: 'off' }, { id: 'high' }], defaultEffort: 'high' } },
  chunks = answer('What is the applicable limitation period?'),
  prepareError, observationError, cursor = events.length - 1, eventReadError,
} = {}) {
  let route;
  let dispose;
  const calls = { reads: 0, ranges: [], leasesReleased: 0, defaults: 0, prepares: 0, requests: [] };
  apply({
    effect(setup) { dispose = setup(); },
    connection: { fetch: { register(value) { route = value; } } },
    sessionQuery: {
      async observeSession(id, options) {
        calls.reads++;
        assert.equal(id, SESSION_ID);
        assert.equal(options.signal.aborted, false);
        if (observationError) throw observationError;
        return {
          header: { id, cwd: '/legal', ...header },
          cursor,
          data: {
            async readEvents(from, end) {
              calls.ranges.push([from, end]);
              if (eventReadError) throw eventReadError;
              return events.slice(from, end);
            },
          },
          projections: { values: { modelSelection: { next: selection } } },
          [Symbol.dispose]() { calls.leasesReleased++; },
        };
      },
    },
    agentDefaultModel: {
      currentSelection() { calls.defaults++; return fallback; },
    },
    llm: {
      async prepareCall(config, signal, adjust) {
        calls.prepares++;
        assert.equal(calls.leasesReleased, 1);
        if (prepareError) throw prepareError;
        const { provider, model, ...controls } = config;
        const adjusted = adjust(controls, info);
        return {
          config: { provider, model, reasoningEffort: info.reasoning?.defaultEffort, ...adjusted },
          async *stream(options) {
            calls.requests.push(options);
            assert.equal(options.signal, signal);
            yield* typeof chunks === 'function' ? chunks(options) : chunks;
          },
        };
      },
    },
  });
  function send(draft, options = {}) {
    return route.fetch(new Request(URL, {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ sessionId: SESSION_ID, draft }), ...options,
    }));
  }
  return { route, calls, send, dispose };
}

const read = async result => (await result).json();

test('registers one owner-scoped Connection POST and uses one bounded text-only call', async () => {
  const raw = '《民法典》第188条 https://example.test/cases/123';
  const h = harness({
    selection: { provider: 'selected', model: 'selected-model', reasoningEffort: 'high' },
    events: [
      user([text(raw), { type: 'file', attachment: { name: 'private.pdf', attachmentId: 'a' } }]),
      user([text('internal instructions')], 'skills'),
      { ...user([text('compaction')]), surfaceOp: { op: 'replace' } },
      { ...user([text('referenced-event synthetic text')]), sourceEventSeqs: [0] },
      assistant(1, [text('tool plan'), { type: 'tool-call', arguments: 'private tool args' }]),
      { type: 'tool/result', surfaceOp: 'append', data: { content: [text('private tool result')] } },
      assistant(1, [text('visible final answer'), { type: 'reasoning', text: 'private reasoning' }]),
      end(1),
      user([text('visible follow-up')]),
      assistant(2, [text('aborted turn assistant prefix')]),
      end(2, 'aborted'),
      assistant(3, [text('still-running turn assistant progress')]),
      { type: 'assistant/attempt', data: { text: 'private attempt' } },
    ],
  });
  assert.deepEqual(inject, ['connection', 'sessionQuery', 'agentDefaultModel', 'llm']);
  assert.equal(h.route.path, '/api/law-question-optimize');
  assert.deepEqual(h.route.methods, ['POST']);
  assert.equal(h.route.requestBody, 'buffered');
  const response = await h.send('');
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('cache-control'), 'no-store');
  assert.deepEqual(await response.json(), { kind: 'success', text: 'What is the applicable limitation period?' });
  assert.equal(h.calls.defaults, 0);
  assert.equal(h.calls.reads, 1);
  assert.equal(h.calls.prepares, 1);
  assert.equal(h.calls.requests.length, 1);
  const [options] = h.calls.requests;
  assert.equal(options.provider, 'selected');
  assert.equal(options.model, 'selected-model');
  assert.equal(options.reasoningEffort, 'off');
  assert.equal(options.maxTokens, 2048);
  assert.equal('tools' in options, false);
  assert.equal('sessionId' in options, false);
  assert.equal('toolHistory' in options, false);
  assert.equal(options.messages.length, 1);
  const [message] = options.messages;
  assert.equal(message.role, 'user');
  assert.equal('id' in message, false);
  assert.equal(message.content.length, 1);
  assert.equal(message.content[0].type, 'text');
  assert.deepEqual(JSON.parse(message.content[0].text), {
    draft: '', dialogue: [
      { role: 'user', text: raw },
      { role: 'assistant', text: 'visible final answer' },
      { role: 'user', text: 'visible follow-up' },
    ],
  });
});

test('reads only the observed event suffix, not newer live messages, and releases failed reads', async () => {
  const h = harness({ events: [user([text('observed')]), user([text('later')])], cursor: 0 });
  assert.equal((await read(h.send(''))).kind, 'success');
  assert.deepEqual(h.calls.ranges, [[0, 1]]);
  assert.deepEqual(JSON.parse(h.calls.requests[0].messages[0].content[0].text).dialogue, [{ role: 'user', text: 'observed' }]);
  const failed = harness({ eventReadError: new Error('private path') });
  assert.deepEqual(await read(failed.send('draft')), { kind: 'error', code: 'session-unavailable' });
  assert.equal(failed.calls.leasesReleased, 1);
  assert.equal(failed.calls.prepares, 0);
});

test('only takes the latest step of each completed turn, not earlier assistant prose', async () => {
  const h = harness({ events: [
    user([text('question')]), assistant(1, [text('progress with no tool block')]),
    assistant(1, [text('final')]), end(1),
    assistant(2, [text('not final')]), assistant(2, [{ type: 'reasoning', text: 'hidden' }]), end(2),
  ] });
  assert.equal((await read(h.send(''))).kind, 'success');
  const prompt = JSON.parse(h.calls.requests[0].messages[0].content[0].text);
  assert.deepEqual(prompt.dialogue.map(row => row.text), ['question', 'final']);
});

test('supports nonempty draft in a new session with no optional model overrides', async () => {
  const h = harness({ info: {} });
  assert.equal((await read(h.send('  my exact draft  '))).kind, 'success');
  assert.equal(h.calls.defaults, 1);
  const [request] = h.calls.requests;
  assert.equal(request.model, 'default-model');
  assert.equal(request.reasoningEffort, undefined);
  assert.deepEqual(JSON.parse(request.messages[0].content[0].text), { draft: '  my exact draft  ', dialogue: [] });
});

test('uses a provider default when off is unavailable and omits new reasoning', async () => {
  const h = harness({
    info: { reasoning: { efforts: [{ id: 'high' }], defaultEffort: 'high' } },
    chunks: [
      { type: 'block-start', index: 1, blockType: 'reasoning' },
      { type: 'reasoning-delta', index: 1, text: 'never show this' },
      { type: 'block-end', index: 1, block: { type: 'reasoning', text: 'never show this' } },
      ...answer('改写后的问题？'),
    ],
  });
  assert.deepEqual(await read(h.send('问题')), { kind: 'success', text: '改写后的问题？' });
  assert.equal(h.calls.requests[0].reasoningEffort, 'high');
});

test('a blank draft without useful text skips the model; empty suggestion does not replace it', async () => {
  const h = harness({ events: [user([{ type: 'image' }]), assistant(1, [text('uncommitted')])] });
  assert.deepEqual(await read(h.send(' \n')), { kind: 'noop', reason: 'no-context' });
  assert.equal(h.calls.prepares, 0);
  const empty = harness({ events: [user([text('unusable prior context')])], chunks: answer('') });
  assert.deepEqual(await read(empty.send('')), { kind: 'noop', reason: 'no-suggestion' });
  assert.equal(empty.calls.requests.length, 1);
});

test('strictly validates requests and rejects missing or subagent sessions', async () => {
  const h = harness();
  for (const request of [
    { body: 'not JSON' },
    { body: JSON.stringify({ draft: 'x', sessionId: '../secret' }) },
    { body: JSON.stringify({ draft: 'x', sessionId: SESSION_ID, dialogue: ['injected'] }) },
    { headers: { 'content-type': 'text/plain' } },
  ]) assert.deepEqual(await read(h.send('x', request)), { kind: 'error', code: 'invalid-request' });
  const oversized = await h.send('中'.repeat(5462));
  assert.equal(oversized.status, 413);
  assert.deepEqual(await oversized.json(), { kind: 'error', code: 'draft-too-long' });
  assert.equal(h.calls.reads, 0);
  for (const inaccessible of [
    harness({ header: { origin: 'subagent' } }), harness({ header: { cwd: undefined } }),
    harness({ observationError: new Error('private storage filename') }),
  ]) {
    assert.deepEqual(await read(inaccessible.send('x')), { kind: 'error', code: 'session-unavailable' });
    assert.equal(inaccessible.calls.requests.length, 0);
  }
});

test('bounds scan, transcript count, individual messages, and serialized bytes', async () => {
  const old = user([text('beyond event window')]);
  const noise = Array(1024).fill({ type: 'step/end' });
  const huge = user([text('😀'.repeat(10_000))]);
  const h = harness({ events: [old, ...noise, ...Array.from({ length: 12 }, (_, i) => user([text(`message ${i}`)])), huge] });
  assert.equal((await read(h.send('draft'))).kind, 'success');
  const { dialogue } = JSON.parse(h.calls.requests[0].messages[0].content[0].text);
  assert.equal(dialogue.length, 8);
  assert.equal(dialogue[0].text, 'message 5');
  assert.equal(dialogue.at(-1).truncated, true);
  assert.equal(dialogue.at(-1).text, '😀'.repeat(1024));
  const large = harness({ events: Array(10).fill(user([text('\u0001'.repeat(5000))])) });
  assert.equal((await read(large.send('draft'))).kind, 'success');
  const framed = JSON.parse(large.calls.requests[0].messages[0].content[0].text);
  assert.ok(Buffer.byteLength(JSON.stringify(framed.dialogue)) <= 12_288);
  const limited = harness({ events: [old, ...noise] });
  assert.deepEqual(await read(limited.send('')), { kind: 'noop', reason: 'no-context' });
  assert.deepEqual(limited.calls.ranges, [[1, 1025]]);
});

test('normalizes editor line endings before returning or comparing a suggestion', async () => {
  const formatted = '  First?\r\nSecond?\rThird?\u2028Fourth?\u2029Fifth?  ';
  const normalized = 'First?\nSecond?\nThird?\nFourth?\nFifth?';
  const h = harness({ chunks: answer(formatted) });
  assert.deepEqual(await read(h.send('old draft')), { kind: 'success', text: normalized });
  const equivalent = harness({ chunks: answer(normalized) });
  assert.deepEqual(await read(equivalent.send(formatted)), { kind: 'noop', reason: 'unchanged' });
});

test('bad, unchanged, and failed responses never produce replacement text or retry', async () => {
  for (const [chunks, expected] of [
    [answer('  question  '), { kind: 'noop', reason: 'unchanged' }],
    [answer(''), { kind: 'error', code: 'invalid-output' }],
    [answer('\u001b[hidden'), { kind: 'error', code: 'invalid-output' }],
    [answer('Attachment \uFFFC?'), { kind: 'error', code: 'invalid-output' }],
    [[{ type: 'block-end', index: 0, block: text('unstructured answer') }, stop], { kind: 'error', code: 'invalid-output' }],
    [[{ type: 'finish', reason: { kind: 'max-tokens' } }], { kind: 'error', code: 'invalid-output' }],
    [[{ type: 'block-start', index: 0, blockType: 'tool-call' }, stop], { kind: 'error', code: 'invalid-output' }],
    [[{ type: 'finish', reason: { kind: 'error', failure: { code: 'PROVIDER_ERROR', message: 'private provider details' } } }],
      { kind: 'error', code: 'model-failure' }],
  ]) {
    const h = harness({ chunks });
    assert.deepEqual(await read(h.send('question')), expected);
    assert.equal(h.calls.requests.length, 1);
  }
  for (const h of [harness({ fallback: null }), harness({ prepareError: { code: 'NO_ADAPTER' } })]) {
    assert.deepEqual(await read(h.send('question')), { kind: 'error', code: 'no-model' });
    assert.equal(h.calls.requests.length, 0);
  }
});

test('deadline returns even while an unresponsive provider still owns the one shot', async (t) => {
  const timeout = new AbortController();
  t.mock.method(AbortSignal, 'timeout', () => timeout.signal);
  const running = Promise.withResolvers();
  const release = Promise.withResolvers();
  const h = harness({
    async *chunks() {
      running.resolve();
      await release.promise; // deliberately ignore the request signal
      yield* answer('Late suggestion must not be returned');
    },
  });
  try {
    const pending = h.send('question');
    await running.promise;
    timeout.abort(new DOMException('Timed out', 'TimeoutError'));
    assert.deepEqual(await read(pending), { kind: 'error', code: 'timeout' });
    t.mock.method(AbortSignal, 'timeout', () => new AbortController().signal);
    assert.deepEqual(await read(h.send('same session still draining')), { kind: 'error', code: 'busy' });
    assert.equal(h.calls.requests.length, 1);
  } finally {
    release.resolve();
  }
});

for (const cause of ['cancelled', 'timeout', 'dispose']) {
  test(`propagates ${cause} and refuses overlapping same-session work`, async (t) => {
    const client = new AbortController();
    const timeout = new AbortController();
    t.mock.method(AbortSignal, 'timeout', () => timeout.signal);
    const running = Promise.withResolvers();
    const h = harness({
      async *chunks({ signal }) {
        const aborted = new Promise(resolve => signal.addEventListener('abort', resolve, { once: true }));
        running.resolve();
        await aborted;
        assert.equal(signal.aborted, true);
      },
    });
    const first = h.send('question', { signal: client.signal });
    await running.promise;
    assert.deepEqual(await read(h.send('second click')), { kind: 'error', code: 'busy' });
    if (cause === 'cancelled') client.abort();
    else if (cause === 'timeout') timeout.abort(new DOMException('Timed out', 'TimeoutError'));
    else h.dispose();
    assert.deepEqual(await read(first), { kind: 'error', code: cause === 'timeout' ? 'timeout' : 'cancelled' });
    assert.equal(h.calls.requests.length, 1);
  });
}
