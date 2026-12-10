import assert from 'node:assert/strict'
import { test } from 'node:test'
import { crc32, deflateRawSync } from 'node:zlib'
import { fetchOfficialText } from '../plugins/research/npc-text.js'

const id = 'ff808081729d1efe01729d50b5c500bf'
const hit = { id, title: '中华人民共和国某法', url: 'https://example.invalid/untrusted-hit-url', lawType: '法律' }
const path = 'prod/20200528/827f65fcb68f40cb941eed996c5212b0.docx'
const file = `https://flkoss.obs-bj2.cucloud.cn/${path}?X-Amz-Signature=signed`
const wordMime = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
const detail = { bbbs: id, title: hit.title, content: { title: '目录不是正文' }, ossFile: { ossWordPath: path } }
const xml = `<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>
    <w:p w:rsidR="00"><w:r><w:t>第一条　</w:t></w:r><w:r><w:t>甲&amp;乙&#x3002;</w:t><w:br/><w:t>A&lt;B</w:t></w:r></w:p>
    <w:tbl><w:tr><w:tc><w:p><w:r><w:t>附表正文</w:t></w:r></w:p></w:tc></w:tr></w:tbl>
  </w:body></w:document>`

function docx(source, { size, crc } = {}) {
  const name = Buffer.from('word/document.xml')
  const raw = Buffer.from(source)
  const data = deflateRawSync(raw)
  const fields = (buf, offset) => {
    buf.writeUInt32LE(crc ?? crc32(raw), offset)
    buf.writeUInt32LE(data.length, offset + 4)
    buf.writeUInt32LE(size ?? raw.length, offset + 8)
    buf.writeUInt16LE(name.length, offset + 12)
  }
  const local = Buffer.alloc(30)
  local.writeUInt32LE(0x04034b50)
  local.writeUInt16LE(20, 4)
  local.writeUInt16LE(8, 8)
  fields(local, 14)
  const entry = Buffer.alloc(46)
  entry.writeUInt32LE(0x02014b50)
  entry.writeUInt16LE(20, 4)
  entry.writeUInt16LE(20, 6)
  entry.writeUInt16LE(8, 10)
  fields(entry, 16)
  const end = Buffer.alloc(22)
  end.writeUInt32LE(0x06054b50)
  end.writeUInt16LE(1, 8)
  end.writeUInt16LE(1, 10)
  end.writeUInt32LE(entry.length + name.length, 12)
  end.writeUInt32LE(local.length + name.length + data.length, 16)
  return Buffer.concat([local, name, data, entry, name, end])
}

const json = (data, code = 200) => Response.json({ data, code })
const word = body => new Response(body, { headers: { 'content-type': wordMime } })

function scenario(overrides = {}) {
  const urls = []
  const calls = []
  const responses = [() => json(detail), () => json({ url: file, urlIn: 'http://172.16.220.27/private' }), () => word(docx(xml))]
  for (const [index, response] of Object.entries(overrides)) responses[index] = response
  return {
    urls, calls,
    fetchImpl: (url, init) => {
      const index = urls.length
      urls.push(url)
      calls.push(init)
      return responses[index]()
    },
  }
}

test('uses the public frontend flow and returns Word body rather than the detail TOC', async () => {
  const { fetchImpl, calls, urls } = scenario()
  assert.deepEqual(await fetchOfficialText(hit, { fetchImpl }), {
    text: '第一条　甲&乙。\nA<B\n附表正文', format: 'docx',
  })
  assert.deepEqual(urls, [
    `https://flk.npc.gov.cn/law-search/search/flfgDetails?bbbs=${id}`,
    `https://flk.npc.gov.cn/law-search/download/pc?format=docx&bbbs=${id}&fileId=`,
    file,
  ])
  for (const { method, credentials, redirect, signal } of calls) {
    assert.equal(method, 'GET')
    assert.equal(credentials, 'omit')
    assert.equal(redirect, 'manual')
    assert.ok(signal instanceof AbortSignal)
  }
})

test('rejects invalid IDs, malformed/challenged responses, and metadata-only details', async () => {
  const { fetchImpl, urls } = scenario()
  assert.equal(await fetchOfficialText({ ...hit, id: '../escape' }, { fetchImpl }), null)
  assert.equal(urls.length, 0)
  for (const response of [
    () => json({ ...detail, bbbs: 'different' }),
    () => json({ bbbs: id, title: '标题', content: '只是摘要' }),
    () => json({ ...detail, ossFile: { ossWordPath: path.replace('.docx', '.pdf') } }),
    () => json(detail, 403),
    () => new Response('<html>验证码</html>', { headers: { 'content-type': 'text/html' } }),
    () => Response.redirect('https://example.com/auth'),
    () => new Response('{broken', { headers: { 'content-type': 'application/json' } }),
  ]) {
    const { fetchImpl, urls } = scenario({ 0: response })
    assert.equal(await fetchOfficialText(hit, { fetchImpl }), null)
    assert.equal(urls.length, 1)
  }
})

test('only follows an exact allowed origin and attachment path, never private or redirected URLs', async () => {
  for (const data of [
    { urlIn: 'http://172.16.220.27/private' },
    { url: file.replace('https:', 'http:') },
    { url: file.replace('flkoss.obs-bj2.cucloud.cn', 'flkoss.obs-bj2.cucloud.cn.example.com') },
    { url: file.replace('https://', 'https://user@') },
    { url: file.replace('cucloud.cn/', 'cucloud.cn:444/') },
    { url: file.replace('20200528', '20200529') },
  ]) {
    const { fetchImpl, urls } = scenario({ 1: () => json(data) })
    assert.equal(await fetchOfficialText(hit, { fetchImpl }), null)
    assert.equal(urls.length, 2)
  }
  const { fetchImpl, urls } = scenario({ 2: () => Response.redirect('http://127.0.0.1/') })
  assert.equal(await fetchOfficialText(hit, { fetchImpl }), null)
  assert.equal(urls.length, 3)
})

test('rejects bad ZIP, wrong CRC, inflate overruns and incomplete or unsupported XML', async () => {
  for (const bytes of [
    Buffer.from('not a ZIP'), docx(xml, { crc: 1 }), docx(xml, { size: 5 }),
    docx(xml, { size: 1024 ** 3 }), docx(xml.slice(0, -9)),
    docx(`<!DOCTYPE a [<!ENTITY remote SYSTEM "https://example.com">]>${xml}`),
    docx(xml.replace('甲&amp;乙', '甲&unknown;乙')),
    docx(xml.replace('附表正文</w:t>', '附表正文</w:t><w:drawing/>')),
  ]) {
    const { fetchImpl } = scenario({ 2: () => word(bytes) })
    assert.equal(await fetchOfficialText(hit, { fetchImpl }), null)
  }
})

test('cancels oversized streams even without Content-Length', async () => {
  let cancelled = false
  const oversize = new ReadableStream({
    pull: controller => controller.enqueue(new Uint8Array(2 * 1024 * 1024 + 1)),
    cancel: () => { cancelled = true },
  })
  const { fetchImpl, urls } = scenario({ 0: () => new Response(oversize, { headers: { 'content-type': 'application/json' } }) })
  assert.equal(await fetchOfficialText(hit, { fetchImpl }), null)
  assert.equal(cancelled, true)
  assert.equal(urls.length, 1)
})

test('does not fetch after pre-abort and cancels in-flight streams', async () => {
  const pre = new AbortController()
  pre.abort()
  const stopped = scenario()
  assert.equal(await fetchOfficialText(hit, { fetchImpl: stopped.fetchImpl, signal: pre.signal }), null)
  assert.equal(stopped.urls.length, 0)

  const controller = new AbortController()
  let cancelled = false
  let started
  const pulling = new Promise(resolve => { started = resolve })
  const slow = new ReadableStream({
    pull: () => { started(); return new Promise(() => {}) },
    cancel: () => { cancelled = true },
  }, { highWaterMark: 0 })
  const { fetchImpl, calls, urls } = scenario({ 2: () => word(slow) })
  const pending = fetchOfficialText(hit, { fetchImpl, signal: controller.signal })
  await pulling
  controller.abort()
  assert.equal(await pending, null)
  assert.equal(cancelled, true)
  assert.equal(urls.length, 3)
  assert.ok(calls[2].signal.aborted)
})

test('times out the full request chain and settles the cancelled fetch', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  let signal
  const pending = fetchOfficialText(hit, { fetchImpl: (_, init) => {
    signal = init.signal
    return new Promise((_, reject) => signal.addEventListener('abort', () => reject(signal.reason), { once: true }))
  } })
  t.mock.timers.tick(12_000)
  assert.equal(await pending, null)
  assert.ok(signal.aborted)
})
