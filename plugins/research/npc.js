const ORIGIN = 'https://flk.npc.gov.cn'
const SEARCH_URL = `${ORIGIN}/law-search/search/list`
const TIMEOUT_MS = 8_000
const MAX_BODY_BYTES = 1024 * 1024
const MAX_RESULTS = 10
const MAX_KEYWORD_LENGTH = 200

const VALIDITY = new Map([
  ['4', '尚未生效'], ['3', '有效'], ['2', '已修改'], ['1', '已废止'],
])

function empty(status, reason, details = {}) {
  return { source: 'npc', status, results: [], ...(reason && { reason }), ...details }
}

function text(value, maxLength) {
  return typeof value === 'string'
    ? value.replace(/<[^<>]*>/g, '').replace(/\s+/g, ' ').trim().slice(0, maxLength)
    : ''
}

function normalize(row) {
  const id = row?.bbbs
  const title = text(row?.title, 512)
  if (typeof id !== 'string' || !/^[\w-]{1,128}$/.test(id) || !title) return null

  const url = new URL('/detail', ORIGIN)
  url.searchParams.set('id', id)
  url.searchParams.set('title', title)
  const lawType = text(row.flxz, 100)
  if (lawType === '修改、废止的决定') url.searchParams.set('type', 'decision')

  const validityCode = typeof row.sxx === 'number' ? String(row.sxx) : row.sxx
  return {
    id,
    title,
    url: url.href,
    lawType,
    publisher: text(row.zdjgName, 200),
    publishedAt: text(row.gbrq, 32),
    effectiveAt: text(row.sxrq, 32),
    validity: VALIDITY.get(validityCode) ?? '',
  }
}

async function cancelBody(body) {
  try {
    await body?.cancel()
  } catch {
    // An errored fetch stream may already have been canceled by fetch itself.
  }
}

async function readJson(response, signal) {
  const body = response.body
  if (!body) return { reason: 'invalid_response' }
  if (Number(response.headers.get('content-length')) > MAX_BODY_BYTES) {
    await cancelBody(body)
    return { reason: 'response_too_large' }
  }

  const reader = body.getReader()
  let cancellation
  const cancel = () => { cancellation ??= cancelBody(reader) }
  signal.addEventListener('abort', cancel, { once: true })
  try {
    const decoder = new TextDecoder()
    let bytes = 0
    let json = ''
    for (;;) {
      signal.throwIfAborted()
      const { done, value } = await reader.read()
      if (done) break
      bytes += value.byteLength
      if (bytes > MAX_BODY_BYTES) {
        cancel()
        return { reason: 'response_too_large' }
      }
      json += decoder.decode(value, { stream: true })
    }
    try {
      return { data: JSON.parse(json + decoder.decode()) }
    } catch {
      return { reason: 'invalid_response' }
    }
  } finally {
    signal.removeEventListener('abort', cancel)
    await cancellation
    reader.releaseLock()
  }
}

async function request(keyword, pageSize, signal, fetchImpl) {
  const response = await fetchImpl(SEARCH_URL, {
    method: 'POST',
    redirect: 'manual',
    credentials: 'omit',
    headers: {
      'content-type': 'application/json;charset=utf-8',
      accept: 'application/json',
    },
    body: JSON.stringify({
      searchRange: 1,
      sxrq: [],
      gbrq: [],
      searchType: keyword.length === 1 ? 1 : 2,
      sxx: [],
      gbrqYear: [],
      flfgCodeId: [],
      zdjgCodeId: [],
      searchContent: keyword,
      orderByParam: { order: '-1', sort: '' },
      pageNum: 1,
      pageSize,
    }),
    signal,
  })
  if (signal.aborted) {
    await cancelBody(response.body)
    signal.throwIfAborted()
  }
  if (!response.ok) {
    await cancelBody(response.body)
    return empty('unavailable', 'http_error', { httpStatus: response.status })
  }
  const mime = response.headers.get('content-type')?.split(';')[0].trim().toLowerCase()
  if (mime && mime !== 'application/json' && !mime.endsWith('+json')) {
    await cancelBody(response.body)
    return empty('unavailable', 'invalid_response')
  }
  const { data, reason } = await readJson(response, signal)
  if (reason) return empty('unavailable', reason)
  if (typeof data?.code !== 'number') return empty('unavailable', 'invalid_response')
  if (data.code !== 200) return empty('unavailable', 'service_error', { serviceCode: data.code })
  if (!Array.isArray(data.rows) || !Number.isSafeInteger(data.total) || data.total < data.rows.length) {
    return empty('unavailable', 'invalid_response')
  }
  if (!data.rows.length) {
    return data.total === 0
      ? empty('no_results', undefined, { total: 0 })
      : empty('unavailable', 'invalid_response')
  }

  const results = []
  for (const row of data.rows) {
    const result = normalize(row)
    if (result) results.push(result)
    if (results.length === pageSize) break
  }
  if (!results.length) return empty('unavailable', 'invalid_response')
  return { source: 'npc', status: 'ok', results, total: data.total }
}

/**
 * Search the NPC's public title index. `total` is the service count, not the page length.
 * An injected fetch must support AbortSignal, just like native fetch.
 */
export async function searchOfficial(keyword, { limit = 5, signal, fetchImpl = globalThis.fetch } = {}) {
  const query = typeof keyword === 'string' ? keyword.trim() : ''
  if (!query || query.length > MAX_KEYWORD_LENGTH) return empty('invalid_query', 'invalid_keyword')
  if (signal?.aborted) return empty('aborted', 'cancelled')
  const pageSize = Number.isFinite(limit) ? Math.max(1, Math.min(MAX_RESULTS, Math.trunc(limit))) : 5

  const controller = new AbortController()
  let failure
  const cancel = (result) => {
    if (!controller.signal.aborted) {
      failure = result
      controller.abort()
    }
  }
  const onAbort = () => cancel(empty('aborted', 'cancelled'))
  signal?.addEventListener('abort', onAbort, { once: true })
  const timer = setTimeout(() => cancel(empty('unavailable', 'timeout')), TIMEOUT_MS)
  try {
    const result = await request(query, pageSize, controller.signal, fetchImpl)
    return failure ?? result
  } catch {
    return failure ?? empty('unavailable', 'network_error')
  } finally {
    clearTimeout(timer)
    signal?.removeEventListener('abort', onAbort)
  }
}
