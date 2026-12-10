import assert from 'node:assert/strict'
import test from 'node:test'
import { searchOfficial } from '../plugins/research/npc.js'

const civilCode = {
  bbbs: 'ff808081729d1efe01729d50b5c500bf',
  title: "<em class='highlight'>中华人民共和国民法典</em>",
  gbrq: '2020-05-28',
  sxrq: '2021-01-01',
  sxx: '3',
  zdjgName: '全国人民代表大会',
  flxz: '法律',
  url: 'https://example.com/ignored',
}

function page(rows, total = rows.length) {
  return Response.json({ code: 200, msg: '查询成功', total, rows })
}

const mockResponse = (response) => async () => response

function unavailable(reason, details = {}) {
  return { source: 'npc', status: 'unavailable', results: [], reason, ...details }
}

test('sends the official public title-search POST and normalizes a result', async () => {
  let calls = 0
  const result = await searchOfficial(' 中华人民共和国民法典 ', {
    limit: 1,
    fetchImpl: async (url, options) => {
      calls++
      assert.equal(url, 'https://flk.npc.gov.cn/law-search/search/list')
      assert.equal(options.method, 'POST')
      assert.equal(options.redirect, 'manual')
      assert.equal(options.credentials, 'omit')
      assert.deepEqual(options.headers, {
        'content-type': 'application/json;charset=utf-8',
        accept: 'application/json',
      })
      assert.equal(options.signal.aborted, false)
      assert.deepEqual(JSON.parse(options.body), {
        searchRange: 1, sxrq: [], gbrq: [], searchType: 2, sxx: [], gbrqYear: [],
        flfgCodeId: [], zdjgCodeId: [], searchContent: '中华人民共和国民法典',
        orderByParam: { order: '-1', sort: '' }, pageNum: 1, pageSize: 1,
      })
      return page([civilCode], 7998)
    },
  })
  assert.equal(calls, 1)
  assert.deepEqual(result, {
    source: 'npc', status: 'ok', total: 7998,
    results: [{
      id: civilCode.bbbs, title: '中华人民共和国民法典',
      url: 'https://flk.npc.gov.cn/detail?id=ff808081729d1efe01729d50b5c500bf&title=%E4%B8%AD%E5%8D%8E%E4%BA%BA%E6%B0%91%E5%85%B1%E5%92%8C%E5%9B%BD%E6%B0%91%E6%B3%95%E5%85%B8',
      publishedAt: '2020-05-28', effectiveAt: '2021-01-01',
      publisher: '全国人民代表大会', lawType: '法律', validity: '有效',
    }],
  })
})

test('caps the requested and returned page and builds official decision links', async () => {
  const result = await searchOfficial('法', {
    limit: 1_000,
    fetchImpl: async (_url, { body }) => {
      assert.equal(JSON.parse(body).pageSize, 10)
      assert.equal(JSON.parse(body).searchType, 1)
      return page([null, ...Array.from({ length: 22 }, (_, i) => ({
        ...civilCode, bbbs: `row-${i}`, title: '决定&next=other', flxz: '修改、废止的决定', sxx: 1,
      }))])
    },
  })
  assert.equal(result.status, 'ok')
  assert.equal(result.results.length, 10)
  const row = result.results[0]
  const url = new URL(row.url)
  assert.equal(url.origin, 'https://flk.npc.gov.cn')
  assert.deepEqual(Object.fromEntries(url.searchParams), {
    id: 'row-0', title: row.title, type: 'decision',
  })
  assert.equal(row.validity, '已废止')
})

test('reports no results only for a valid empty successful page', async () => {
  assert.deepEqual(await searchOfficial('法律', { fetchImpl: mockResponse(page([])) }), {
    source: 'npc', status: 'no_results', results: [], total: 0,
  })
  for (const response of [
    page([], 5), page([civilCode], 0), page([{ title: 'Missing id' }]),
    Response.json({ code: 200, total: 0 }), Response.json({ code: 200, rows: [] }),
  ]) {
    assert.deepEqual(await searchOfficial('法律', { fetchImpl: mockResponse(response) }),
      unavailable('invalid_response'))
  }
})

test('reports HTTP, JSON API, malformed-response, and transport failures', async () => {
  for (const [response, expected] of [
    [Response.redirect('https://example.com/'), unavailable('http_error', { httpStatus: 302 })],
    [new Response(null, { status: 503 }), unavailable('http_error', { httpStatus: 503 })],
    [Response.json({ code: 403, rows: [], total: 0 }), unavailable('service_error', { serviceCode: 403 })],
    [new Response('<html>verify</html>', { headers: { 'content-type': 'text/html' } }), unavailable('invalid_response')],
    [new Response('{', { headers: { 'content-type': 'application/json' } }), unavailable('invalid_response')],
  ]) {
    assert.deepEqual(await searchOfficial('法律', { fetchImpl: mockResponse(response) }), expected)
  }
  const fetchImpl = async () => { throw new Error('untrusted network detail') }
  assert.deepEqual(await searchOfficial('法律', { fetchImpl }), unavailable('network_error'))
})

test('rejects both declared and streamed oversized JSON bodies', async () => {
  for (const response of [
    new Response('{}', {
      headers: { 'content-type': 'application/json', 'content-length': '2000000' },
    }),
    new Response(new Uint8Array(1024 * 1024 + 1), {
      headers: { 'content-type': 'application/json' },
    }),
  ]) {
    assert.deepEqual(await searchOfficial('法律', { fetchImpl: mockResponse(response) }),
      unavailable('response_too_large'))
  }
})

test('rejects invalid inputs and pre-aborted calls without a request', async () => {
  let calls = 0
  const fetchImpl = async () => { calls++; return page([]) }
  for (const keyword of [undefined, {}, '  ', '规'.repeat(201)]) {
    assert.deepEqual(await searchOfficial(keyword, { fetchImpl }), {
      source: 'npc', status: 'invalid_query', results: [], reason: 'invalid_keyword',
    })
  }
  assert.deepEqual(await searchOfficial('法律', { fetchImpl, signal: AbortSignal.abort() }), {
    source: 'npc', status: 'aborted', results: [], reason: 'cancelled',
  })
  assert.equal(calls, 0)
})

test('honors caller cancellation during an in-flight request', async () => {
  const caller = new AbortController()
  let requestSignal
  let fetchSettled = false
  const result = searchOfficial('法律', {
    signal: caller.signal,
    fetchImpl: async (_url, { signal }) => {
      requestSignal = signal
      try {
        await new Promise((_, reject) => {
          signal.addEventListener('abort', () => reject(signal.reason), { once: true })
        })
      } finally {
        await Promise.resolve()
        fetchSettled = true
      }
    },
  })
  caller.abort()
  assert.deepEqual(await result, { source: 'npc', status: 'aborted', results: [], reason: 'cancelled' })
  assert.equal(requestSignal.aborted, true)
  assert.equal(fetchSettled, true)
})

test('times out even when a response body stalls', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  let startReading
  const reading = new Promise((resolve) => { startReading = resolve })
  let streamCancelled = false
  const response = new Response(new ReadableStream({
    pull() { startReading(); return new Promise(() => {}) },
    cancel() { streamCancelled = true },
  }, { highWaterMark: 0 }), { headers: { 'content-type': 'application/json' } })
  const result = searchOfficial('法律', { fetchImpl: mockResponse(response) })
  await reading
  t.mock.timers.tick(8_000)
  assert.deepEqual(await result, unavailable('timeout'))
  assert.equal(streamCancelled, true)
})
