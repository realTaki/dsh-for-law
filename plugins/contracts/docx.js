import { decodeEntities, documentPart } from '../common/word-part.js';

export const MAX_DOCX_BYTES = 8 * 1024 * 1024;
const WORD_NS = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';

export function extractDocx(bytes) {
  if (!bytes.byteLength || bytes.byteLength > MAX_DOCX_BYTES) throw new Error('DOCX 必须小于或等于 8 MiB。');
  const warnings = new Set();
  let xml;
  try {
    xml = documentPart(Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength), name => {
      if (/^word\/(?:header|footer|footnotes|endnotes|comments)/.test(name)) warnings.add('未比对页眉页脚、脚注尾注或批注。');
      if (/^word\/(?:media|embeddings)\//.test(name)) warnings.add('未比对图片或嵌入对象。');
      if (name === 'word/numbering.xml') warnings.add('未重建 Word 自动编号；手工输入的条号保留。');
    });
  } catch { /* invalid ZIP, encoding or compressed part */ }
  if (!xml) throw new Error('无法读取 DOCX 正文（损坏、加密或不支持的容器）。');

  const invalid = () => { throw new Error('无法可靠解析 DOCX 正文结构。'); };
  const token = /<!--[\s\S]*?-->|<\?[\s\S]*?\?>|<(\/?)([\w:.-]+)((?:\s+[\w:.-]+\s*=\s*(?:"[^"<]*"|'[^'<]*'))*)\s*(\/?)>|([^<]+)/gy;
  const stack = [];
  const blocks = [];
  let root = false, body = false, paragraph = null, paragraphCount = 0, tableCount = 0, total = 0;
  const append = value => {
    paragraph.text += value;
    total += value.length;
    if (total > 180_000 || paragraph.text.length > 6000) throw new Error('正文或单个段落超过试用版处理上限。');
  };
  const finish = () => {
    if (paragraph.text.trim()) blocks.push(paragraph);
    paragraph = null;
    if (blocks.length > 600) throw new Error('正文超过 600 个非空段落。');
  };
  while (token.lastIndex < xml.length) {
    const part = token.exec(xml);
    if (!part) invalid();
    const [, closed, name, attrs, empty, raw] = part;
    const parent = stack.at(-1);
    const skipped = parent?.skip;
    if (raw !== undefined) {
      if (!skipped && parent?.name === 'w:t' && paragraph) append(decodeEntities(raw));
      else if (!skipped && raw.trim()) invalid();
      continue;
    }
    if (!name) continue;
    if (closed) {
      if (!parent || attrs || empty || stack.pop().name !== name) invalid();
      if (name === 'w:p' && !parent.skip) finish();
      continue;
    }
    // Explicitly refuse namespace shadowing rather than classifying foreign tags as Word content.
    const namespace = /\sxmlns:w\s*=\s*(["'])(.*?)\1/.exec(attrs)?.[2];
    if (namespace !== undefined && namespace !== WORD_NS) invalid();
    if (!parent) {
      if (root || name !== 'w:document' || namespace !== WORD_NS || empty) invalid();
      root = true;
    } else if (parent.name === 'w:document') {
      if (body || name !== 'w:body' || empty) invalid();
      body = true;
    }
    const revision = /^w:(?:ins|del|moveFrom|moveTo|[\w]*Change|cellIns|cellDel|cellMerge)$/.test(name);
    if (revision) warnings.add('检测到修订标记：仅比较提取出的正文，内联删除和移出不计入正文；未比对修订历史或结构修订。');
    const omit = /^(?:w:(?:del|moveFrom|drawing|pict|object|altChunk|txbxContent)|mc:AlternateContent|m:oMath(?:Para)?)$/.test(name);
    if (omit && !revision) warnings.add('正文含未提取的图形、公式、文本框或外部内容。');
    if (/^w:(?:numPr|sym|fldSimple|fldChar|footnoteReference|endnoteReference|vanish|webHidden)$/.test(name)) {
      warnings.add('正文含自动编号、域、特殊符号、注脚引用或隐藏文字；请核对原件。');
    }
    const entry = { name, skip: skipped || omit };
    if (!entry.skip) {
      if (name === 'w:tbl') entry.table = ++tableCount;
      if (name === 'w:tr' || name === 'w:tc' || name === 'w:p') {
        // Content controls can wrap a row or cell. Stop at the innermost table.
        let table, row, cell;
        for (let i = stack.length - 1; i >= 0; i--) {
          const ancestor = stack[i];
          if (ancestor.table) { table = ancestor; break; }
          if (ancestor.col) cell ??= ancestor;
          if (ancestor.row) row ??= ancestor;
        }
        if (name === 'w:tr' && table) entry.row = table.rows = (table.rows ?? 0) + 1;
        if (name === 'w:tc' && row) entry.col = row.cols = (row.cols ?? 0) + 1;
        if (name === 'w:p') {
          if (paragraph || !body) invalid();
          paragraphCount++;
          const location = table && row && cell
            ? `表 ${table.table} · 行 ${row.row} · 单元格 ${cell.col} · 段 ${paragraphCount}`
            : `正文段 ${paragraphCount}`;
          paragraph = { location, text: '' };
          if (empty) finish();
        }
      }
      if (name === 'w:t' && (!paragraph || parent?.name !== 'w:r')) invalid();
      if (paragraph && parent?.name === 'w:r') {
        if (name === 'w:tab') append('\t');
        if (name === 'w:br' || name === 'w:cr') append('\n');
        if (name === 'w:noBreakHyphen') append('\u2011');
        if (name === 'w:softHyphen') append('\u00ad');
      }
    }
    if (!empty) stack.push(entry);
    if (stack.length > 128) invalid();
  }
  if (!root || !body || stack.length || !blocks.length) invalid();
  return { blocks, warnings: [...warnings] };
}
