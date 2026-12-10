import { crc32, deflateRawSync, inflateRawSync } from 'node:zlib';
import { decodeEntities } from '../common/word-part.js';
import { extractDocx, MAX_DOCX_BYTES } from './docx.js';

const DOCUMENT = 'word/document.xml';
const WORD = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
const XML = 'http://www.w3.org/XML/1998/namespace';
const XMLNS = 'http://www.w3.org/2000/xmlns/';
const MAX_XML = 12 * 1024 * 1024; // Same main-part bound as documentPart.
const MAX_MEMBER = 32 * 1024 * 1024;
const MAX_INFLATED = 64 * 1024 * 1024;
const utf8 = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true });
const badZip = () => { throw new Error('DOCX ZIP 损坏或使用了不支持的容器结构。'); };
const badXml = () => { throw new Error('无法可靠解析 DOCX XML 结构。'); };
const unsupported = location => { throw new Error(`不支持在此位置生成修订：${location}。`); };

function checkExtra(extra) {
  // Never copy extra fields that would introduce alternate names, ZIP64 sizes,
  // encryption, or an archive layout the 32-bit headers don't describe.
  for (let at = 0; at < extra.length;) {
    if (at + 4 > extra.length) badZip();
    const tag = extra.readUInt16LE(at);
    if ([0x0001, 0x0017, 0x7075, 0x9901].includes(tag)) badZip();
    at += 4 + extra.readUInt16LE(at + 2);
    if (at > extra.length) badZip();
  }
}

function readZip(bytes) {
  const u16 = at => bytes.readUInt16LE(at);
  const u32 = at => bytes.readUInt32LE(at);
  const end = bytes.length - 22;
  if (end < 0 || u32(end) !== 0x06054b50 || u32(end + 4) !== 0 || u16(end + 20) !== 0) badZip();
  const count = u16(end + 10), directory = u32(end + 16);
  if (count > 1024 || count !== u16(end + 8) || directory + u32(end + 12) !== end) badZip();
  const entries = [], seen = new Set();
  let cursor = directory, document, inflated = 0;
  for (let i = 0; i < count; i++) {
    if (cursor + 46 > end || u32(cursor) !== 0x02014b50 || u16(cursor + 34) !== 0) badZip();
    const nameLength = u16(cursor + 28), extraLength = u16(cursor + 30);
    const nameEnd = cursor + 46 + nameLength;
    const next = nameEnd + extraLength + u16(cursor + 32);
    if (!nameLength || next > end) badZip();
    const nameBytes = bytes.subarray(cursor + 46, nameEnd);
    let name;
    try { name = utf8.decode(nameBytes); } catch { badZip(); }
    const key = name.toLowerCase();
    if (seen.has(key) || /[\\:\u0000-\u0020\u007f%]/u.test(name) || name.split('/').some((p, i, all) =>
      p === '.' || p === '..' || (!p && i !== all.length - 1))) badZip();
    if (key === '_xmlsignatures' || key.startsWith('_xmlsignatures/')) throw new Error('不支持已签名的 DOCX。');
    seen.add(key);
    checkExtra(bytes.subarray(nameEnd, nameEnd + extraLength));
    const flags = u16(cursor + 8), method = u16(cursor + 10);
    const crc = u32(cursor + 16), packed = u32(cursor + 20), size = u32(cursor + 24);
    const local = u32(cursor + 42), descriptor = !!(flags & 8);
    if (flags & ~(method === 8 ? 0x080e : 0x0808) || (method !== 0 && method !== 8) ||
        (method === 0 && packed !== size) || size > MAX_MEMBER || (inflated += size) > MAX_INFLATED ||
        local + 30 > directory || u32(local) !== 0x04034b50 || u16(local + 6) !== flags ||
        u16(local + 8) !== method || u16(local + 26) !== nameLength) badZip();
    const data = local + 30 + nameLength + u16(local + 28), dataEnd = data + packed;
    if (dataEnd > directory || !nameBytes.equals(bytes.subarray(local + 30, local + 30 + nameLength))) badZip();
    checkExtra(bytes.subarray(local + 30 + nameLength, data));
    for (const [at, value] of [[local + 14, crc], [local + 18, packed], [local + 22, size]]) {
      const field = u32(at);
      if (field !== value && (!descriptor || field !== 0)) badZip();
    }
    const entry = { name, local, method, descriptor, data, dataEnd, crc, size, central: bytes.subarray(cursor, next) };
    if (name === DOCUMENT) document = entry;
    entries.push(entry);
    cursor = next;
  }
  if (!document || !document.size || document.size > MAX_XML || cursor !== end) badZip();
  const localOrder = [...entries].sort((a, b) => a.local - b.local);
  if (localOrder[0].local !== 0) badZip();
  for (let i = 0; i < localOrder.length; i++) {
    const entry = localOrder[i], limit = localOrder[i + 1]?.local ?? directory;
    const { dataEnd, data, descriptor, crc, size } = entry;
    let at = dataEnd;
    if (descriptor) {
      if (limit - at === 16 && u32(at) === 0x08074b50) at += 4;
      if (limit - at !== 12 || u32(at) !== crc || u32(at + 4) !== dataEnd - data || u32(at + 8) !== size) badZip();
    } else if (limit !== at) badZip();
    entry.end = limit;
  }
  return { entries, localOrder, document, end };
}

function inflateMember(bytes, { method, data, dataEnd, size, crc }) {
  const packed = bytes.subarray(data, dataEnd);
  let raw = packed;
  if (method === 8) {
    let result;
    try { result = inflateRawSync(packed, { maxOutputLength: Math.max(size, 1), info: true }); }
    catch { badZip(); }
    if (result.engine.bytesWritten !== packed.length) badZip();
    raw = result.buffer;
  }
  if (raw.length !== size || crc32(raw) !== crc) badZip();
  return raw;
}

function writeZip(bytes, zip, raw) {
  const { document, localOrder, entries, end } = zip;
  const packed = document.method === 8 ? deflateRawSync(raw) : raw;
  const values = [crc32(raw), packed.length, raw.length];
  const header = Buffer.from(bytes.subarray(document.local, document.data));
  const trailer = Buffer.from(bytes.subarray(document.dataEnd, document.end));
  const central = Buffer.from(document.central);
  for (let i = 0; i < 3; i++) {
    const at = 14 + i * 4;
    if (!document.descriptor || header.readUInt32LE(at) !== 0) header.writeUInt32LE(values[i], at);
    if (document.descriptor) trailer.writeUInt32LE(values[i], trailer.length - 12 + i * 4);
    central.writeUInt32LE(values[i], 16 + i * 4);
  }
  const records = [], offsets = new Map();
  let offset = 0;
  for (const entry of localOrder) {
    offsets.set(entry, offset);
    if (entry === document) {
      records.push(header, packed, trailer);
      offset += header.length + packed.length + trailer.length;
    } else {
      records.push(bytes.subarray(entry.local, entry.end));
      offset += entry.end - entry.local;
    }
  }
  for (const entry of entries) {
    const record = entry === document ? central : Buffer.from(entry.central);
    record.writeUInt32LE(offsets.get(entry), 42);
    records.push(record);
  }
  const eocd = Buffer.from(bytes.subarray(end));
  eocd.writeUInt32LE(offset, 16);
  records.push(eocd);
  const result = Buffer.concat(records);
  if (result.length > MAX_DOCX_BYTES) throw new Error('修订后的 DOCX 超过大小上限。');
  return result;
}

const INVALID_XML_CHAR = /[^\u0009\u000a\u000d\u0020-\uD7FF\uE000-\uFFFD\u{10000}-\u{10FFFF}]/u;
const NON_PLAIN = /[^\u0020-\uD7FF\uE000-\uFFFD\u{10000}-\u{10FFFF}]/u;
const XML_WS = /^[\x20\x09\x0a\x0d]*$/;
const REVISION = /^(?:ins|del|moveFrom|moveTo|\w*Change|cellIns|cellDel|cellMerge|delText|delInstrText|conflictIns|conflictDel|(?:moveFrom|moveTo|customXml(?:Ins|Del|MoveFrom|MoveTo|ConflictIns|ConflictDel))Range(?:Start|End))$/;
const PROTECTION = /^(?:documentProtection|writeProtection)$/;
const WORD_EXTENSION = /^http:\/\/schemas\.microsoft\.com\/office\/word\//;
const RELATIONSHIPS = 'http://schemas.openxmlformats.org/package/2006/relationships';
const CONTENT_TYPES = 'http://schemas.openxmlformats.org/package/2006/content-types';
const OFFICE_DOCUMENT = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument';
const DOCX_CONTENT_TYPE = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml';
const QNAME = '[A-Za-z_][\\w.-]*(?::[A-Za-z_][\\w.-]*)?';
const ATTRIBUTE = `[\\x20\\x09\\x0a\\x0d]+(${QNAME})[\\x20\\x09\\x0a\\x0d]*=[\\x20\\x09\\x0a\\x0d]*(?:"([^"<]*)"|'([^'<]*)')`;
const partsOf = name => name.includes(':') ? name.split(':') : ['', name];

function parseXml(xml, main, retainTree = main) {
  // A bounded XML tokenizer with namespace checking. Keep character offsets for
  // the main part; never reserialize its unselected content.
  const token = new RegExp(`<!--[\\s\\S]*?-->|<\\?[\\s\\S]*?\\?>|<!\\[CDATA\\[[\\s\\S]*?\\]\\]>|<(\\/?)(${QNAME})((?:${ATTRIBUTE.replace(/\((?!\?)/g, '(?:')})*)[\\x20\\x09\\x0a\\x0d]*(\\/?)>|([^<]+)`, 'gy');
  const attributes = new RegExp(ATTRIBUTE, 'gy');
  if (INVALID_XML_CHAR.test(xml)) badXml();
  let root, count = 0, declaration = false;
  const start = xml.startsWith('\uFEFF') ? 1 : 0;
  token.lastIndex = start;
  const stack = [];
  while (token.lastIndex < xml.length) {
    const part = token.exec(xml);
    if (!part) badXml();
    const [source, closing, name, attr, empty, text] = part;
    const parent = stack.at(-1), at = part.index, end = token.lastIndex;
    if (text !== undefined) {
      if ((!parent && !XML_WS.test(text)) || text.includes(']]>')) badXml();
      if (text.includes('&')) decodeEntities(text);
      continue;
    }
    if (!name) {
      if (source.startsWith('<!--')) {
        const content = source.slice(4, -3);
        if (content.includes('--') || content.endsWith('-')) badXml();
      } else if (source.startsWith('<?')) {
        if (/^<\?xml(?:\s|\?)/i.test(source)) {
          if (parent || at !== start || declaration || !/^<\?xml\s+version\s*=\s*(['"])1\.0\1(?:\s+encoding\s*=\s*(['"])[Uu][Tt][Ff]-8\2)?(?:\s+standalone\s*=\s*(['"])(?:yes|no)\3)?\s*\?>$/.test(source)) badXml();
          declaration = true;
        } else if (!/^<\?[^\s?]+(?:\s[\s\S]*)?\?>$/.test(source)) badXml();
      } else if (main || !parent) badXml(); // Main-part CDATA is not supported by extractDocx.
      if (parent) parent.special = true;
      continue;
    }
    if (closing) {
      if (empty || attr || parent?.name !== name) badXml();
      stack.pop();
      parent.close = at;
      parent.end = end;
      continue;
    }
    if (++count > 180_000 || stack.length >= 128) badXml();
    const list = new Map();
    attributes.lastIndex = 0;
    while (attributes.lastIndex < attr.length) {
      const attribute = attributes.exec(attr);
      if (!attribute || list.has(attribute[1])) badXml();
      list.set(attribute[1], decodeEntities(attribute[2] ?? attribute[3]));
    }
    let ns = parent?.ns ?? null;
    let declared = false;
    for (const [key, value] of list) {
      if (key !== 'xmlns' && !key.startsWith('xmlns:')) continue;
      const prefix = key === 'xmlns' ? '' : key.slice(6);
      if (prefix === 'xmlns' || value === XMLNS || (prefix === 'xml') !== (value === XML) || (prefix && !value) ||
          (main && prefix === 'w' && value !== WORD)) badXml();
      if (!declared) { ns = Object.create(ns); declared = true; }
      ns[prefix] = value;
    }
    const uriOf = prefix => prefix === 'xml' ? XML : ns?.[prefix] ?? '';
    const [prefix, local] = partsOf(name), uri = uriOf(prefix);
    if ((prefix && !uri) || (main && uri === WORD && prefix !== 'w')) badXml();
    const expanded = new Set();
    for (const key of list.keys()) {
      if (key === 'xmlns' || key.startsWith('xmlns:')) continue;
      const [p, l] = partsOf(key), u = p ? uriOf(p) : '';
      const field = `${u}\0${l}`;
      if ((p && !u) || expanded.has(field)) badXml();
      expanded.add(field);
    }
    if ((uri === WORD || WORD_EXTENSION.test(uri)) && REVISION.test(local)) throw new Error('DOCX 已含修订，不能叠加新修订。');
    if (uri === WORD && PROTECTION.test(local)) throw new Error('不支持带编辑保护的 DOCX。');
    if (uri === RELATIONSHIPS && local === 'Relationship' && /\/digital-signature\//.test(list.get('Type') ?? '')) {
      throw new Error('不支持已签名的 DOCX。');
    }
    const node = { name, local, uri, ns, attrs: list, start: at, open: end, close: end, end, empty, parent };
    if (!parent) {
      if (root) badXml();
      root = node;
    }
    if (retainTree && parent) (parent.children ??= []).push(node);
    if (!empty) stack.push(node);
  }
  if (!root || stack.length) badXml();
  return root;
}

function memberXml(raw, name) {
  // Unrelated binary members are opaque. Detect conventional XML members and
  // UTF-8 XML-looking parts even under a different name.
  if (!/\.(?:xml|rels)$/i.test(name) && !/^\uFEFF?[\x20\x09\x0a\x0d]*</.test(raw.subarray(0, 128).toString('utf8'))) return;
  let xml;
  try { xml = utf8.decode(raw); } catch { badXml(); }
  return xml;
}

function checkPackageDocument(types, relationships) {
  // Support the extractor's minimal, main-part-only ZIP fixtures. For an OPC
  // container, do not edit a same-named XML part unless it is the active story.
  if (!types && !relationships) return;
  const overrides = types?.children?.filter(node => node.uri === CONTENT_TYPES && node.local === 'Override' &&
    node.attrs.get('PartName')?.toLowerCase() === `/${DOCUMENT}`) ?? [];
  const offices = relationships?.children?.filter(node => node.uri === RELATIONSHIPS && node.local === 'Relationship' &&
    node.attrs.get('Type')?.endsWith('/officeDocument')) ?? [];
  if (types?.uri !== CONTENT_TYPES || types.local !== 'Types' || relationships?.uri !== RELATIONSHIPS || relationships.local !== 'Relationships' ||
      overrides.length !== 1 || overrides[0].attrs.get('ContentType') !== DOCX_CONTENT_TYPE ||
      offices.length !== 1 || offices[0].attrs.get('Type') !== OFFICE_DOCUMENT ||
      ![DOCUMENT, `/${DOCUMENT}`].includes(offices[0].attrs.get('Target')) ||
      ![undefined, 'Internal'].includes(offices[0].attrs.get('TargetMode'))) {
    throw new Error('DOCX 包的主文档关系或内容类型不受支持。');
  }
}

const OMIT = /^(?:w:(?:drawing|pict|object|altChunk|txbxContent)|mc:AlternateContent|m:oMath(?:Para)?)$/;
function locateParagraphs(root) {
  const paragraphs = new Map();
  const [body] = root.children ?? [];
  if (root.name !== 'w:document' || root.ns?.w !== WORD || root.children?.length !== 1 || body.name !== 'w:body') badXml();
  let tables = 0, para = 0, fields = 0;
  function visit(node, table, row, cell) {
    if (OMIT.test(node.name)) return;
    if (node.name === 'w:tbl') { table = { number: ++tables, rows: 0 }; row = cell = undefined; }
    if (node.name === 'w:tr' && table) row = { number: ++table.rows, cells: 0 };
    if (node.name === 'w:tc' && row) cell = ++row.cells;
    if (node.name === 'w:p') {
      para++;
      const location = table && row && cell ? `表 ${table.number} · 行 ${row.number} · 单元格 ${cell} · 段 ${para}` : `正文段 ${para}`;
      paragraphs.set(location, { node, fields });
    }
    if (node.name === 'w:fldChar') {
      const kind = node.attrs.get('w:fldCharType');
      if (kind === 'begin') fields++;
      else if (kind === 'end' && fields) fields--;
      else if (kind !== 'separate' || !fields) badXml();
    }
    for (const child of node.children ?? []) visit(child, table, row, cell);
  }
  visit(body);
  if (fields) badXml();
  return paragraphs;
}

const RUN_PROPERTIES = new Set(('rStyle rFonts b bCs i iCs caps smallCaps strike dstrike outline shadow emboss imprint ' +
  'noProof color spacing w kern position sz szCs highlight u effect bdr shd fitText vertAlign rtl cs em lang eastAsianLayout').split(' '));
const RUN_ATTR = /^w:rsid(?:R|RPr|Del)$/;

function plainRuns(xml, { node, fields }, location) {
  let ancestor = node.parent;
  while (ancestor?.name === 'w:tc' && ancestor.parent?.name === 'w:tr' && ancestor.parent.parent?.name === 'w:tbl') {
    ancestor = ancestor.parent.parent.parent;
  }
  if (fields || ancestor?.name !== 'w:body' || ancestor.parent?.name !== 'w:document' || node.special) unsupported(location);
  const children = node.children ?? [];
  const runs = [];
  let offset = 0;
  for (let i = children[0]?.name === 'w:pPr' ? 1 : 0; i < children.length; i++) {
    const run = children[i], parts = run.children ?? [];
    const props = parts[0]?.name === 'w:rPr' ? parts[0] : null;
    const t = parts[props ? 1 : 0];
    if (run.name !== 'w:r' || run.special || [...run.attrs.keys()].some(key => !RUN_ATTR.test(key)) ||
        parts.length !== (props ? 2 : 1) || t.name !== 'w:t' || t.empty || t.special || t.children ||
        [...t.attrs].some(([key, value]) => key !== 'xml:space' || (value !== 'preserve' && value !== 'default')) ||
        (props && (props.attrs.size || props.special || (props.children ?? []).some(prop =>
          !prop.name.startsWith('w:') || !RUN_PROPERTIES.has(prop.name.slice(2)) || prop.special || prop.children)))) unsupported(location);
    const text = decodeEntities(xml.slice(t.open, t.close));
    if (!text || NON_PLAIN.test(text) || ((text.startsWith(' ') || text.endsWith(' ')) && t.attrs.get('xml:space') !== 'preserve')) unsupported(location);
    runs.push({ run, t, text, from: offset, to: offset + text.length, format: props ? xml.slice(props.start, props.end) : '' });
    offset += text.length;
  }
  if (!runs.length) unsupported(location);
  return runs;
}

const escapeText = text => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
function trackParagraph(xml, { runs, edits }, nextId) {
  // Slice only the original text, never text produced by an earlier edit. Runs
  // outside the edit boundaries and whitespace between runs are copied raw.
  function render(from, to, deleted = false) {
    if (from === to) return '';
    let piece = '';
    for (let i = 0; i < runs.length; i++) {
      const item = runs[i], { run, t } = item;
      if (item.to <= from || item.from >= to) continue;
      if (i && from <= item.from) piece += xml.slice(runs[i - 1].run.end, run.start);
      const a = Math.max(from, item.from), b = Math.min(to, item.to);
      if (!deleted && a === item.from && b === item.to) piece += xml.slice(run.start, run.end);
      else piece += renderRun(item, item.text.slice(a - item.from, b - item.from), deleted);
    }
    return piece;
  }
  function renderRun({ run, t }, text, deleted) {
    const tag = deleted ? 'w:delText' : 'w:t';
    const space = t.attrs.get('xml:space') === 'preserve' || text.startsWith(' ') || text.endsWith(' ') ? ' xml:space="preserve"' : '';
    return xml.slice(run.start, t.start) + `<${tag}${space}>${escapeText(text)}</${tag}>` + xml.slice(t.end, run.end);
  }
  let cursor = 0, result = '';
  const wrap = (tag, content) => `<w:${tag} w:id="${nextId()}" w:author="DSH">${content}</w:${tag}>`;
  for (const edit of edits) {
    result += render(cursor, edit.from);
    result += wrap('del', render(edit.from, edit.to, true));
    if (edit.replacement) result += wrap('ins', renderRun(edit.first, edit.replacement, false));
    cursor = edit.to;
  }
  return result + render(cursor, runs.at(-1).to);
}

function prepare(bytes, edits) {
  if (!(bytes instanceof Uint8Array) || !bytes.byteLength || bytes.byteLength > MAX_DOCX_BYTES) {
    throw new Error('DOCX 必须是至多 8 MiB 的非空字节数组。');
  }
  if (!Array.isArray(edits) || edits.length > 1000) throw new Error('修订列表无效或超过上限。');
  const input = Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const zip = readZip(input);
  let xml, root, types, relationships;
  for (const entry of zip.entries) {
    const raw = inflateMember(input, entry);
    const source = memberXml(raw, entry.name);
    const key = entry.name.toLowerCase();
    if (entry === zip.document) {
      xml = source;
      root = parseXml(xml, true);
    } else if (key === '[content_types].xml') {
      types = parseXml(source, false, true);
    } else if (key === '_rels/.rels') {
      relationships = parseXml(source, false, true);
    } else if (source !== undefined) {
      parseXml(source, false);
    }
  }
  checkPackageDocument(types, relationships);
  const paragraphs = locateParagraphs(root);
  const { blocks } = extractDocx(input);
  const extracted = new Map(blocks.map(block => [block.location, block.text]));
  const total = blocks.reduce((sum, block) => sum + block.text.length, 0);
  return { input, zip, xml, paragraphs, extracted, total, layouts: new Map() };
}

function planEdit({ xml, paragraphs, extracted, layouts }, entry) {
  const { location, original, replacement } = entry ?? {};
  if (typeof location !== 'string' || !location || typeof original !== 'string' || !original ||
      typeof replacement !== 'string' || original.length > 6000 || replacement.length > 6000 ||
      NON_PLAIN.test(original) || NON_PLAIN.test(replacement) || original === replacement) {
    throw new Error('修订须提供位置及非空纯文本原文，替换可为空且应与原文不同。');
  }
  const paragraph = paragraphs.get(location), text = extracted.get(location);
  if (!paragraph || text === undefined) throw new Error(`修订位置不存在：${location}。`);
  const from = text.indexOf(original), to = from + original.length;
  if (from === -1) throw new Error(`修订原文不匹配：${location}。`);
  if (text.indexOf(original, from + 1) !== -1) throw new Error(`修订原文定位重复：${location}。`);
  if (!layouts.has(location)) {
    try {
      const runs = plainRuns(xml, paragraph, location);
      if (runs.map(run => run.text).join('') !== text) unsupported(location);
      layouts.set(location, runs);
    } catch (error) {
      layouts.set(location, error);
    }
  }
  const runs = layouts.get(location);
  if (!Array.isArray(runs)) throw runs;
  const hits = runs.filter(run => run.from < to && run.to > from);
  if (!hits.length || hits.some(run => run.format !== hits[0].format)) unsupported(location);
  return { location, runs, from, to, replacement, first: hits[0], length: text.length, delta: replacement.length - original.length };
}

/** Preflight edits independently, without combining their ranges or writing a ZIP. */
export function checkTrackedRevisions(bytes, edits) {
  const source = prepare(bytes, edits);
  return Array.from(edits, entry => {
    try {
      const { length, delta } = planEdit(source, entry);
      if (length + delta > 6000) throw new Error('修订后的段落超过上限。');
      if (source.total + delta > 180_000) throw new Error('修订后的正文超过上限。');
    } catch (error) {
      return error instanceof Error ? error.message : '无法验证修订。';
    }
    return undefined;
  });
}

/** Apply exact, explicit, inline tracked edits to a copy of a bounded DOCX ZIP. */
export function applyTrackedRevisions(bytes, edits) {
  const source = prepare(bytes, edits);
  const { input, zip, xml } = source;
  const selected = new Map();
  let projected = source.total;
  for (const entry of edits) {
    const { location, runs, length, delta, ...edit } = planEdit(source, entry);
    if (!selected.has(location)) selected.set(location, { runs, length, edits: [] });
    const plan = selected.get(location);
    plan.edits.push(edit);
    plan.length += delta;
    projected += delta;
  }
  if (projected > 180_000) throw new Error('修订后的正文超过上限。');
  const plans = [...selected.values()].sort((a, b) => a.runs[0].run.start - b.runs[0].run.start);
  for (const plan of plans) {
    if (plan.length > 6000) throw new Error('修订后的段落超过上限。');
    plan.edits.sort((a, b) => a.from - b.from);
    if (plan.edits.some((edit, i) => i && edit.from < plan.edits[i - 1].to)) throw new Error('修订范围重叠或冲突。');
  }
  if (!plans.length) return Buffer.from(input);
  const output = [];
  let cursor = 0, id = 0;
  for (const plan of plans) {
    output.push(xml.slice(cursor, plan.runs[0].run.start), trackParagraph(xml, plan, () => ++id));
    cursor = plan.runs.at(-1).run.end;
  }
  output.push(xml.slice(cursor));
  const raw = Buffer.from(output.join(''), 'utf8');
  if (raw.length > MAX_XML) throw new Error('修订后的 DOCX 正文 XML 超过大小上限。');
  return writeZip(input, zip, raw);
}
