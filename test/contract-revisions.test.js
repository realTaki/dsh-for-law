import assert from 'node:assert/strict';
import { test } from 'node:test';
import { crc32, deflateRawSync, inflateRawSync } from 'node:zlib';
import { extractDocx } from '../plugins/contracts/docx.js';
import { applyTrackedRevisions, checkTrackedRevisions } from '../plugins/contracts/revisions.js';

const WORD = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
const REL = 'http://schemas.openxmlformats.org/package/2006/relationships';
const OFFICE = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const MAIN = 'word/document.xml';
const declaration = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
const document = body => `${declaration}<w:document xmlns:w="${WORD}"><w:body>${body}</w:body></w:document>`;
const run = (text, format = '', space = '') => `<w:r>${format}<w:t${space}>${text}</w:t></w:r>`;
const p = text => `<w:p>${run(text)}</w:p>`;
const table = inner => `<w:tbl><w:tblPr/><w:tblGrid><w:gridCol w:w="6000"/></w:tblGrid><w:tr><w:tc><w:tcPr/>${inner}</w:tc></w:tr></w:tbl>`;
const edit = (original, replacement, location = '正文段 1') => ({ location, original, replacement });
const contents = '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
  '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
  '<Default Extension="xml" ContentType="application/xml"/>' +
  '<Default Extension="bin" ContentType="application/octet-stream"/>' +
  '<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>' +
  '<Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/></Types>';
const relationships = inner => `<Relationships xmlns="${REL}">${inner}</Relationships>`;
const officeRelationship = (type, target) => `<Relationship Id="rId1" Type="${OFFICE}/${type}" Target="${target}"/>`;
const styles = `<w:styles xmlns:w="${WORD}"><w:style w:type="paragraph" w:styleId="Body"><w:name w:val="Body"/></w:style></w:styles>`;

function zip(members, reverseDirectory = false) {
  const locals = [], directory = [];
  let offset = 0;
  for (const [key, value, opts = {}] of members) {
    const name = Buffer.from(key), raw = Buffer.from(value), method = opts.method ?? 8;
    const packed = method === 0 ? raw : deflateRawSync(raw);
    const a = Buffer.alloc(30), b = Buffer.alloc(46);
    const extra = opts.metadata ? Buffer.from([0x55, 0x54, 5, 0, 1, 42, 0, 0, 0]) : Buffer.alloc(0);
    const comment = Buffer.from(opts.metadata ? 'preserve ZIP metadata' : '');
    a.writeUInt32LE(0x04034b50, 0);
    b.writeUInt32LE(0x02014b50, 0);
    a.writeUInt16LE(20, 4);
    b.writeUInt16LE(20, 4);
    b.writeUInt16LE(20, 6);
    const flags = (opts.descriptor ? 8 : 0) | (opts.flags ?? 0);
    a.writeUInt16LE(flags, 6);
    b.writeUInt16LE(flags, 8);
    a.writeUInt16LE(method, 8);
    b.writeUInt16LE(method, 10);
    a.writeUInt32LE(0x58210000, 10);
    b.writeUInt32LE(0x58210000, 12);
    b.writeUInt32LE(0x20, 38);
    a.writeUInt16LE(name.length, 26);
    b.writeUInt16LE(name.length, 28);
    a.writeUInt16LE(extra.length, 28);
    b.writeUInt16LE(extra.length, 30);
    b.writeUInt16LE(comment.length, 32);
    b.writeUInt32LE(offset, 42);
    const values = [crc32(raw), packed.length, raw.length];
    const trailer = Buffer.alloc(opts.descriptor ?? 0);
    if (trailer.length === 16) trailer.writeUInt32LE(0x08074b50, 0);
    for (let i = 0; i < values.length; i++) {
      b.writeUInt32LE(values[i], 16 + 4 * i);
      if (trailer.length) trailer.writeUInt32LE(values[i], trailer.length - 12 + 4 * i);
      else a.writeUInt32LE(values[i], 14 + 4 * i);
    }
    const record = Buffer.concat([a, name, extra, packed, trailer]);
    locals.push(record);
    directory.push(Buffer.concat([b, name, extra, comment]));
    offset += record.length;
  }
  const central = Buffer.concat(reverseDirectory ? directory.reverse() : directory);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(members.length, 8);
  end.writeUInt16LE(members.length, 10);
  end.writeUInt32LE(central.length, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, central, end]);
}

function fixture(body, extra = [], mainOptions) {
  return zip([
    ['[Content_Types].xml', contents, { method: 0 }],
    ['_rels/.rels', relationships(officeRelationship('officeDocument', MAIN))],
    [MAIN, document(body), mainOptions],
    ['word/_rels/document.xml.rels', relationships(officeRelationship('styles', 'styles.xml'))],
    ['word/styles.xml', styles, { descriptor: 12, metadata: true }],
    ['word/media/object.bin', Buffer.from([0, 0xff, 2, 0xcc, 0, 6]), { method: 0, metadata: true }],
    ...extra,
  ], true);
}

function inspectZip(bytes) {
  const eocd = bytes.length - 22;
  const directory = bytes.readUInt32LE(eocd + 16);
  const parts = [];
  let ptr = directory;
  while (ptr < eocd) {
    assert.equal(bytes.readUInt32LE(ptr), 0x02014b50);
    const offset = bytes.readUInt32LE(ptr + 42), nameLength = bytes.readUInt16LE(ptr + 28);
    const name = bytes.toString('utf8', ptr + 46, ptr + 46 + nameLength);
    const next = ptr + 46 + nameLength + bytes.readUInt16LE(ptr + 30) + bytes.readUInt16LE(ptr + 32);
    const data = offset + 30 + bytes.readUInt16LE(offset + 26) + bytes.readUInt16LE(offset + 28);
    const packed = bytes.subarray(data, data + bytes.readUInt32LE(ptr + 20));
    const raw = bytes.readUInt16LE(ptr + 10) === 8 ? inflateRawSync(packed) : packed;
    assert.equal(bytes.readUInt32LE(offset), 0x04034b50);
    assert.equal(bytes.readUInt32LE(ptr + 16), crc32(raw));
    assert.equal(bytes.readUInt32LE(ptr + 24), raw.length);
    const central = Buffer.from(bytes.subarray(ptr, next));
    central.writeUInt32LE(0, 42); // Other central-directory metadata must remain byte identical.
    parts.push([name, { offset, data, central, raw }]);
    ptr = next;
  }
  assert.equal(parts.length, bytes.readUInt16LE(eocd + 10));
  const ordered = [...parts].sort((a, b) => a[1].offset - b[1].offset);
  ordered.forEach(([, part], i) => { part.local = bytes.subarray(part.offset, ordered[i + 1]?.[1].offset ?? directory); });
  return new Map(parts);
}

const docXml = bytes => inspectZip(bytes).get(MAIN).raw.toString('utf8');
function disposition(xml, accept) {
  // Acceptance discards deletions and unwraps inserts; rejection does the
  // inverse and restores `w:delText` to the normal text tag.
  return xml.replace(/<w:(ins|del) w:id="\d+" w:author="DSH">([\s\S]*?)<\/w:\1>/g, (_, kind, content) => {
    if (accept) return kind === 'ins' ? content : '';
    return kind === 'del' ? content.replace(/(<\/?w:)delText(?=[ >])/g, '$1t') : '';
  });
}
const projected = (xml, accept) => extractDocx(zip([[MAIN, disposition(xml, accept)]])).blocks;

const bold = '<w:rPr><w:b/><w:color w:val="123456"/></w:rPr>';
const italics = '<w:rPr><w:i/></w:rPr>';

test('writes true tracked changes and preserves every non-main ZIP record and original bytes', () => {
  const body = '<w:p w:rsidR="01234567"><w:pPr><w:pStyle w:val="Body"/></w:pPr>' +
    run('甲&amp;𠀀旧 价!尾', bold) + run('未选段内', italics) + '</w:p>' + p('未选段落') +
    '<w:sectPr><w:pgSz w:w="11906" w:h="16838"/></w:sectPr>';
  const input = fixture(body, [], { descriptor: 16, metadata: true });
  const original = Buffer.from(input);
  const change = edit('𠀀旧 价!', ' 新<价>& 𠀁 ');
  const output = applyTrackedRevisions(input, [change]);
  assert(Buffer.isBuffer(output));
  assert.notStrictEqual(output, input);
  assert.deepEqual(input, original);
  assert.deepEqual(applyTrackedRevisions(new Uint8Array(input), [change]), output);
  const before = inspectZip(input), after = inspectZip(output);
  assert.deepEqual([...before.keys()], [...after.keys()]);
  for (const [name, old] of before) {
    if (name === MAIN) continue;
    assert.deepEqual(after.get(name).raw, old.raw, name);
    assert.deepEqual(after.get(name).central, old.central, name);
    assert.deepEqual(after.get(name).local, old.local, name);
  }
  const xml = after.get(MAIN).raw.toString('utf8');
  assert.match(xml, /<w:del w:id="1" w:author="DSH"><w:r><w:rPr><w:b\/><w:color w:val="123456"\/><\/w:rPr><w:delText>𠀀旧 价!<\/w:delText><\/w:r><\/w:del>/u);
  assert.match(xml, /<w:ins w:id="2" w:author="DSH"><w:r><w:rPr><w:b\/><w:color w:val="123456"\/><\/w:rPr><w:t xml:space="preserve"> 新&lt;价&gt;&amp; 𠀁 <\/w:t><\/w:r><\/w:ins>/u);
  const unchangedMarkup = [run('未选段内', italics), p('未选段落'), '<w:pPr><w:pStyle w:val="Body"/></w:pPr>', '<w:sectPr><w:pgSz w:w="11906" w:h="16838"/></w:sectPr>'];
  for (const markup of unchangedMarkup) assert(xml.includes(markup));
  assert.deepEqual(projected(xml, false), extractDocx(input).blocks);
  assert.deepEqual(projected(xml, true), [
    { location: '正文段 1', text: '甲& 新<价>& 𠀁 尾未选段内' },
    { location: '正文段 2', text: '未选段落' },
  ]);
  assert.deepEqual(extractDocx(output).blocks, projected(xml, true));
  assert.match(extractDocx(output).warnings.join(' '), /修订标记/);
});

test('finds exact extraction anchors in nested tables and applies selected same-format spans and deletes in original order', () => {
  const inner = '<w:p>' + run('合同价款', bold) + '\n  ' + run(' 壹佰 元', bold, ' xml:space="preserve"') + '</w:p>';
  const outer = p('首期付款') + table(inner) + p('原约定不变');
  const input = fixture('<w:p/>' + p('删除指定 日期，期限到五月。') + table(outer), [], { method: 0 });
  const [, , target] = extractDocx(input).blocks;
  assert.equal(target.location, '表 2 · 行 1 · 单元格 1 · 段 4');
  const changes = [edit('款 壹佰', '款 贰佰', target.location), edit('期限到五月', '期限到六月', '正文段 2'), edit('指定 日期，', '', '正文段 2')];
  const bytes = applyTrackedRevisions(input, changes);
  assert.deepEqual(bytes, applyTrackedRevisions(input, [...changes].reverse()));
  const xml = docXml(bytes);
  assert.deepEqual([...xml.matchAll(/<w:(ins|del) w:id="(\d+)"/g)].map(m => m.slice(1)), [
    ['del', '1'], ['del', '2'], ['ins', '3'], ['del', '4'], ['ins', '5'],
  ]);
  assert.deepEqual(projected(xml, false), extractDocx(input).blocks);
  assert.deepEqual(projected(xml, true).map(block => block.text), ['删除期限到六月。', '首期付款', '合同价款 贰佰 元', '原约定不变']);
  assert.doesNotMatch(xml, /<w:t[^>]*><\/w:t>/); // Adjacent edits in the same run do not create empty runs.
  assert.match(xml, /<w:delText>款<\/w:delText>.*\n  <w:r><w:rPr><w:b\/><w:color w:val="123456"\/><\/w:rPr><w:delText xml:space="preserve"> 壹佰<\/w:delText>/u);
});

test('never hunts another paragraph or accepts ambiguous, stale, overlapping, empty or no-op instructions', () => {
  const input = fixture(p('abcdef') + p('哈哈哈 abcdef') + p('在这里'));
  const original = Buffer.from(input);
  assert.throws(() => applyTrackedRevisions(input, [edit('abc', 'xxx', '正文段 9')]), /位置不存在/);
  assert.throws(() => applyTrackedRevisions(input, [edit('在这里', '不在这里')]), /原文不匹配/);
  assert.throws(() => applyTrackedRevisions(input, [edit('哈哈', '哈', '正文段 2')]), /定位重复/);
  assert.throws(() => applyTrackedRevisions(input, [edit('abc', 'xxx'), edit('bcd', '')]), /重叠或冲突/);
  assert.throws(() => applyTrackedRevisions(input, [edit('abc', 'xxx'), edit('abc', 'xxx')]), /重叠或冲突/);
  assert.throws(() => applyTrackedRevisions(input, [edit('abc', 'xyz'), edit('xyz', '')]), /原文不匹配/);
  for (const invalid of [edit('', 'x'), edit('abc', 'abc'), edit('abc', 'x\ny'), edit('abc', '\ud800'), edit('abc', '\u0001')]) {
    assert.throws(() => applyTrackedRevisions(input, [invalid]), /非空纯文本/);
  }
  const noop = applyTrackedRevisions(input, []);
  assert.deepEqual(noop, input);
  assert.notStrictEqual(noop, input);
  assert.deepEqual(input, original);
  assert.deepEqual(projected(docXml(applyTrackedRevisions(input, [edit('abcdef', '')])), true), extractDocx(input).blocks.slice(1));
});

test('preflights each suggestion independently without producing or modifying a package', () => {
  const input = fixture(p('abcdef') + p('重复重复'));
  const snapshot = Buffer.from(input);
  const candidates = [edit('abc', 'x'), edit('bcd', 'y'), edit('not present', 'x'), edit('重复', 'x', '正文段 2'), edit('', 'z')];
  const results = checkTrackedRevisions(input, candidates);
  assert.deepEqual(results.slice(0, 2), [undefined, undefined]); // Overlap matters only when exporting both.
  assert.match(results[2], /原文不匹配/);
  assert.match(results[3], /定位重复/);
  assert.match(results[4], /非空纯文本/);
  assert.throws(() => applyTrackedRevisions(input, candidates.slice(0, 2)), /重叠或冲突/);
  assert.throws(() => checkTrackedRevisions(fixture(p('abcdef') + '<w:p><w:ins/></w:p>'), candidates), /已含修订/);
  assert.deepEqual(input, snapshot);
});

test('refuses unsupported paragraph shapes without affecting unrelated selected locations', () => {
  const cases = [
    ['<w:p>' + run('ab', bold) + run('cd', italics) + '</w:p>', 'abcd'],
    ['<w:p><w:r><w:t>ab</w:t><w:tab/><w:t>cd</w:t></w:r></w:p>', 'ab'],
    ['<w:p><w:hyperlink>' + run('abc') + '</w:hyperlink></w:p>', 'abc'],
    ['<w:sdt><w:sdtContent>' + p('abc') + '</w:sdtContent></w:sdt>', 'abc'],
    ['<w:p>' + run(' abc') + '</w:p>', 'abc'],
    ['<w:p>' + run('abc', '<w:rPr><w:vanish/></w:rPr>') + '</w:p>', 'abc'],
    ['<w:p><w:r><w:t>ab<!-- split -->c</w:t></w:r></w:p>', 'abc'],
    ['<w:p><w:bookmarkStart w:id="7" w:name="test"/>' + run('abc') + '<w:bookmarkEnd w:id="7"/></w:p>', 'abc'],
  ];
  for (const [body, original] of cases) {
    const input = fixture(body + p('其他段落'));
    assert.throws(() => applyTrackedRevisions(input, [edit(original, 'xx')]), /不支持在此位置/, body);
    assert(docXml(applyTrackedRevisions(input, [edit('其他', '该', '正文段 2')])).includes(body));
  }
  const fields = fixture('<w:p><w:r><w:fldChar w:fldCharType="begin"/></w:r><w:r><w:fldChar w:fldCharType="separate"/></w:r></w:p>' + p('字段结果') +
    '<w:p><w:r><w:fldChar w:fldCharType="end"/></w:r></w:p>' + p('可编辑段'));
  assert.throws(() => applyTrackedRevisions(fields, [edit('结果', '内容', '正文段 2')]), /不支持在此位置/);
  assert.match(docXml(applyTrackedRevisions(fields, [edit('可编辑', '已编辑', '正文段 4')])), /已编辑/);
});

test('rejects revisions including obscure ranges, alternate-prefix story revisions, and protected or signed packages', () => {
  for (const marker of ['<w:ins/>', '<w:del/>', '<w:moveFromRangeStart/>', '<w:customXmlDelRangeEnd/>', '<w:rPrChange/>', '<w:cellMerge/>']) {
    assert.throws(() => applyTrackedRevisions(fixture(p('原文') + '<w:p>' + marker + '</w:p>'), [edit('原文', '新文')]), /已含修订/);
  }
  const header = `<x:hdr xmlns:x="${WORD}"><x:p><x:ins><x:r><x:t>旧修订</x:t></x:r></x:ins></x:p></x:hdr>`;
  assert.throws(() => applyTrackedRevisions(fixture(p('原文'), [['word/header1.xml', header]]), [edit('原文', '新文')]), /已含修订/);
  const settings = `<w:settings xmlns:w="${WORD}"><w:documentProtection w:enforcement="1"/></w:settings>`;
  assert.throws(() => applyTrackedRevisions(fixture(p('原文'), [['word/settings.xml', settings]]), [edit('原文', '新文')]), /编辑保护/);
  const signed = fixture(p('原文'), [['_xmlsignatures/sig1.xml', '<Signature/>']]);
  assert.throws(() => applyTrackedRevisions(signed, [edit('原文', '新文')]), /已签名/);
  const signatureRel = relationships(`<Relationship Id="sig" Type="${REL}/digital-signature/origin" Target="nonstandard.sigs"/>`);
  assert.throws(() => applyTrackedRevisions(fixture(p('原文'), [['word/_rels/other.xml.rels', signatureRel]]), [edit('原文', '新文')]), /已签名/);
});

test('fails closed on malformed XML, wrong namespace, duplicate or corrupted ZIP entries and unsupported flags', () => {
  for (const invalid of [
    fixture('<!DOCTYPE foo>' + p('原文')),
    fixture('<w:p xmlns:w="urn:other">' + run('原文') + '</w:p>'),
    fixture('<w:p w:rsidR="a" w:rsidR="b">' + run('原文') + '</w:p>'),
    fixture(p('原文 &unknown;')),
    fixture(p('原文'), [['word/styles.xml', styles]]),
    fixture(p('原文'), [['word/Document.xml', document(p('不同'))]]),
    fixture(p('原文'), [['word/media/encrypted.bin', 'x', { flags: 1 }]]),
    zip([['[Content_Types].xml', contents], ['_rels/.rels', relationships(officeRelationship('officeDocument', 'word/real.xml'))],
      [MAIN, document(p('原文'))], ['word/real.xml', document(p('实际正文'))]]),
    fixture(p('原文')).subarray(0, -1),
  ]) assert.throws(() => applyTrackedRevisions(invalid, [edit('原文', '新文')]));
  const corrupt = fixture(p('原文'));
  corrupt[inspectZip(corrupt).get('word/media/object.bin').data] ^= 1;
  assert.throws(() => applyTrackedRevisions(corrupt, [edit('原文', '新文')]), /ZIP 损坏/);
});
