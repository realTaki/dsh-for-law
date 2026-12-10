import { decodeEntities, documentPart } from '../common/word-part.js'

const ORIGIN = 'https://flk.npc.gov.cn'
// Exact public object-store origin returned by the NPC site's download/pc API.
const FILE_ORIGIN = 'https://flkoss.obs-bj2.cucloud.cn'
const FILE_PATH = /^prod\/\d{8}\/[a-f\d]{32}\.docx$/i
const TIMEOUT_MS = 12_000
const MAX_JSON = 2 * 1024 * 1024
const MAX_DOCX = 8 * 1024 * 1024
const MAX_TEXT = 1_000_000
const WORD_NS = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main'

async function stop(stream) {
  try { await stream?.cancel() } catch { /* already closed/errored */ }
}

async function get(url, accept, max, mimeTypes, signal, fetchImpl) {
  signal.throwIfAborted()
  const response = await fetchImpl(url.href, {
    method: 'GET', redirect: 'manual', credentials: 'omit', headers: { accept }, signal,
  })
  const { body } = response
  const mime = response.headers.get('content-type')?.split(';')[0].trim().toLowerCase()
  if (signal.aborted || response.status !== 200 || response.redirected || !body ||
      !mimeTypes.includes(mime) || Number(response.headers.get('content-length')) > max) {
    await stop(body)
    return null
  }

  const reader = body.getReader()
  let cancellation
  const cancel = () => { cancellation ??= stop(reader) }
  signal.addEventListener('abort', cancel, { once: true })
  try {
    let bytes = Buffer.alloc(0)
    let size = 0
    for (;;) {
      signal.throwIfAborted()
      const { done, value } = await reader.read()
      signal.throwIfAborted()
      if (done) return bytes.subarray(0, size)
      const next = size + value.byteLength
      if (next > max) return null
      if (next > bytes.length) {
        const grown = Buffer.allocUnsafe(Math.min(max, Math.max(next, bytes.length * 2, 16 * 1024)))
        bytes.copy(grown, 0, 0, size)
        bytes = grown
      }
      bytes.set(value, size)
      size = next
    }
  } finally {
    signal.removeEventListener('abort', cancel)
    cancel()
    await cancellation
    reader.releaseLock()
  }
}

async function getData(path, params, signal, fetchImpl) {
  const url = new URL(path, ORIGIN)
  url.search = new URLSearchParams(params)
  const bytes = await get(url, 'application/json', MAX_JSON, ['application/json'], signal, fetchImpl)
  const value = bytes && JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes))
  return value?.code === 200 ? value.data : null
}

// NPC's current DOCX export uses the conventional w: prefix. Read body paragraphs
// in document order (including tables), joining runs without inventing spaces. Fail
// closed on alternate body representations which this reader cannot transcribe.
function extractText(xml) {
  if (!xml) return null
  const tokens = /<!--[\s\S]*?-->|<\?[\s\S]*?\?>|<(\/?)([\w:.-]+)((?:\s+[\w:.-]+\s*=\s*(?:"[^"<]*"|'[^'<]*'))*)\s*(\/?)>|([^<]+)/gy
  const unsupported = /^(?:w:(?:altChunk|ins|del|moveFrom|moveTo|drawing|pict|object|sym|numPr|fldSimple|fldChar|footnoteReference|endnoteReference|vanish|webHidden)|mc:AlternateContent|m:oMath(?:Para)?)$/
  const stack = []
  const lines = []
  let root = false
  let body = false
  let paragraph = null
  let length = 0
  let position = 0
  function append(value) {
    length += value.length
    if (length > MAX_TEXT) throw new Error('Word text too large')
    paragraph.push(value)
  }
  while (position < xml.length) {
    const match = tokens.exec(xml)
    if (!match) return null
    position = tokens.lastIndex
    const [token, closing, name, attributes, empty, chars] = match
    const parent = stack.at(-1)
    if (chars !== undefined) {
      if (parent === 'w:t' && paragraph) append(decodeEntities(chars))
      else if (chars.trim()) return null
      continue
    }
    if (!name) continue // XML declaration or comment; neither carries legal text.
    if (closing) {
      if (attributes || empty || stack.pop() !== name) return null
      if (name === 'w:p' && paragraph) {
        const line = paragraph.join('').trim()
        if (line) lines.push(line)
        paragraph = null
      }
      continue
    }
    if (!stack.length) {
      if (root || name !== 'w:document' || empty ||
          !new RegExp(`\\sxmlns:w\\s*=\\s*(["'])${WORD_NS.replaceAll('.', '\\.')}\\1`).test(attributes)) return null
      root = true
    } else if (parent === 'w:document') {
      if (name !== 'w:body' || body || empty) return null
      body = true
    } else if (unsupported.test(name) || parent === 'w:t') return null
    if (name === 'w:p' && !empty) {
      if (!body || paragraph) return null
      paragraph = []
    }
    if (name === 'w:t' && (!paragraph || parent !== 'w:r')) return null
    if (parent === 'w:r' && paragraph) {
      if (name === 'w:tab') append('\t')
      else if (name === 'w:br' || name === 'w:cr') append('\n')
      else if (name === 'w:noBreakHyphen') append('\u2011')
    }
    if (!empty) {
      stack.push(name)
      if (stack.length > 128) return null
    }
  }
  return root && body && !stack.length && lines.length ? lines.join('\n') : null
}

async function fetchText(hit, signal, fetchImpl) {
  const params = { bbbs: hit.id }
  // The current site's data.content is only a table of contents; never use it as text.
  const endpoint = hit.lawType === '修改、废止的决定' ? 'xgwjDetails' : 'flfgDetails'
  const detail = await getData(`/law-search/search/${endpoint}`, params, signal, fetchImpl)
  const path = detail?.ossFile?.ossWordPath
  if (detail?.bbbs !== hit.id || typeof path !== 'string' || !FILE_PATH.test(path)) return null

  const download = await getData('/law-search/download/pc', { format: 'docx', ...params, fileId: '' }, signal, fetchImpl)
  if (typeof download?.url !== 'string' || download.url.length > 8_192) return null
  const file = new URL(download.url)
  if (file.origin !== FILE_ORIGIN || file.username || file.password || file.hash || file.pathname !== `/${path}`) return null

  const wordMime = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
  const docx = await get(file, wordMime, MAX_DOCX, [wordMime, 'application/octet-stream'], signal, fetchImpl)
  const text = docx && extractText(documentPart(docx))
  return text ? { text, format: 'docx' } : null
}

/** Return official document body text, or null on any unavailable/unsupported response. */
export async function fetchOfficialText(hit, { signal, fetchImpl = globalThis.fetch } = {}) {
  if (typeof hit?.id !== 'string' || !/^[\w-]{1,128}$/.test(hit.id) || signal?.aborted) return null
  const controller = new AbortController()
  const abort = () => controller.abort()
  signal?.addEventListener('abort', abort, { once: true })
  const timer = setTimeout(abort, TIMEOUT_MS)
  try {
    // Any injected fetch must honor AbortSignal, as native fetch does.
    const result = await fetchText(hit, controller.signal, fetchImpl)
    return controller.signal.aborted ? null : result
  } catch {
    return null
  } finally {
    clearTimeout(timer)
    signal?.removeEventListener('abort', abort)
  }
}
