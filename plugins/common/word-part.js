import { crc32, inflateRawSync } from 'node:zlib'

const MAX_XML = 12 * 1024 * 1024
const DOCUMENT_XML = 'word/document.xml'

// Read just the main Word part from a bounded regular ZIP. No filesystem writes,
// relationship resolution, external entities, or support for ZIP64/encryption.
export function documentPart(bytes, onPart) {
  const u16 = offset => bytes.readUInt16LE(offset)
  const u32 = offset => bytes.readUInt32LE(offset)
  // Reject ZIP comments and other unsupported archive layouts.
  const end = bytes.length - 22
  if (end < 0 || u32(end) !== 0x06054b50 || u32(end + 4) !== 0 || u16(end + 20) !== 0) return null
  const count = u16(end + 10)
  const start = u32(end + 16)
  if (count !== u16(end + 8) || count > 1024 || start + u32(end + 12) !== end) return null
  let selected
  let pos = start
  for (let i = 0; i < count; i++) {
    if (pos + 46 > end || u32(pos) !== 0x02014b50) return null
    const nameSize = u16(pos + 28)
    const next = pos + 46 + nameSize + u16(pos + 30) + u16(pos + 32)
    if (next > end) return null
    const name = bytes.toString('utf8', pos + 46, pos + 46 + nameSize)
    onPart?.(name)
    if (name === DOCUMENT_XML) {
      if (selected !== undefined || u16(pos + 34) !== 0) return null
      selected = pos
    }
    pos = next
  }
  if (selected === undefined || pos !== end) return null
  const flags = u16(selected + 8)
  const method = u16(selected + 10)
  const crc = u32(selected + 16)
  const packed = u32(selected + 20)
  const unpacked = u32(selected + 24)
  const local = u32(selected + 42)
  if (flags & ~0x080e || ![0, 8].includes(method) || !unpacked || unpacked > MAX_XML ||
      local + 30 > start || u32(local) !== 0x04034b50 || u16(local + 6) !== flags ||
      u16(local + 8) !== method || u16(local + 26) !== DOCUMENT_XML.length) return null
  const begin = local + 30 + u16(local + 26) + u16(local + 28)
  if (begin + packed > start || bytes.toString('ascii', local + 30, local + 30 + DOCUMENT_XML.length) !== DOCUMENT_XML) return null
  const data = bytes.subarray(begin, begin + packed)
  const xml = method === 0 ? data : inflateRawSync(data, { maxOutputLength: unpacked })
  if (xml.length !== unpacked || crc32(xml) !== crc) return null
  return new TextDecoder('utf-8', { fatal: true }).decode(xml)
}

const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" }

export function decodeEntities(value) {
  return value.replace(/&(?:#(\d+);|#x([\da-fA-F]+);|([a-z]+);)?/g, (_, decimal, hex, name) => {
    if (name && Object.hasOwn(ENTITIES, name)) return ENTITIES[name]
    const cp = decimal ? Number(decimal) : hex ? Number.parseInt(hex, 16) : NaN
    if (cp === 9 || cp === 10 || cp === 13 || (cp >= 32 && cp <= 0xD7FF) ||
        (cp >= 0xE000 && cp <= 0xFFFD) || (cp >= 0x10000 && cp <= 0x10FFFF)) return String.fromCodePoint(cp)
    throw new Error('Invalid XML entity')
  })
}
