import assert from 'node:assert/strict';
import { test } from 'node:test';
import { crc32, deflateRawSync } from 'node:zlib';
import { extractDocx } from '../plugins/contracts/docx.js';
import { apply } from '../plugins/contracts/index.js';

const wrapper = body => `<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${body}</w:body></w:document>`;
const p = text => `<w:p><w:r><w:t>${text}</w:t></w:r></w:p>`;
const table = text => `<w:tbl><w:tr><w:tc>${p(text)}</w:tc></w:tr></w:tbl>`;
function fixture(body, extra = {}) {
  const locals = [], central = [];
  let offset = 0;
  for (const [key, value] of Object.entries({ 'word/document.xml': wrapper(body), ...extra })) {
    const name = Buffer.from(key), raw = Buffer.from(value), packed = deflateRawSync(raw);
    const a = Buffer.alloc(30), b = Buffer.alloc(46);
    a.writeUInt32LE(0x04034b50, 0);
    b.writeUInt32LE(0x02014b50, 0);
    a.writeUInt16LE(20, 4);
    b.writeUInt16LE(20, 4);
    b.writeUInt16LE(20, 6);
    for (const [entry, method, pos] of [[a, 8, 14], [b, 10, 16]]) {
      entry.writeUInt16LE(8, method);
      entry.writeUInt32LE(crc32(raw), pos);
      entry.writeUInt32LE(packed.length, pos + 4);
      entry.writeUInt32LE(raw.length, pos + 8);
      entry.writeUInt16LE(name.length, pos + 12);
    }
    b.writeUInt32LE(offset, 42);
    offset += a.length + name.length + packed.length;
    locals.push(a, name, packed);
    central.push(b, name);
  }
  const directory = Buffer.concat(central);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(central.length / 2, 8);
  end.writeUInt16LE(central.length / 2, 10);
  end.writeUInt32LE(directory.length, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, directory, end]);
}

test('extracts text runs and table anchors, warns about omitted Word parts', () => {
  const { blocks, warnings } = extractDocx(fixture(
    '<w:p><w:r><w:t>甲&amp;乙</w:t><w:tab/><w:t>￥10</w:t><w:br/><w:t>本条有效。</w:t></w:r></w:p>' + table('30 天'),
    { 'word/footer1.xml': 'omit', 'word/numbering.xml': 'omit' },
  ));
  assert.deepEqual(blocks, [
    { location: '正文段 1', text: '甲&乙\t￥10\n本条有效。' },
    { location: '表 1 · 行 1 · 单元格 1 · 段 2', text: '30 天' },
  ]);
  assert.match(warnings.join(' '), /页眉页脚.*自动编号/);
});

test('retains table anchors through content controls and nested tables', () => {
  const { blocks } = extractDocx(fixture('<w:tbl><w:sdt><w:sdtContent><w:tr><w:sdt><w:sdtContent><w:tc>' +
    p('外层') + table('内层') + '</w:tc></w:sdtContent></w:sdt></w:tr></w:sdtContent></w:sdt></w:tbl>'));
  assert.deepEqual(blocks.map(block => block.location), [
    '表 1 · 行 1 · 单元格 1 · 段 1', '表 2 · 行 1 · 单元格 1 · 段 2',
  ]);
});

test('keeps inserted text and excludes inline deleted text, with a warning', () => {
  const { blocks, warnings } = extractDocx(fixture('<w:p><w:del><w:r><w:delText>旧版</w:delText></w:r></w:del><w:ins><w:r><w:t>新版</w:t></w:r></w:ins></w:p>'));
  assert.equal(blocks[0].text, '新版');
  assert.match(warnings.join(' '), /修订标记/);
});

test('rejects non-Word, unsafe XML, empty bodies and oversized paragraphs', () => {
  assert.throws(() => extractDocx(Buffer.from('test')), /无法读取/);
  assert.throws(() => extractDocx(fixture('<!DOCTYPE test>' + p('不可读'))), /无法可靠解析/);
  assert.throws(() => extractDocx(fixture(p('   '))), /无法可靠解析/);
  assert.throws(() => extractDocx(fixture(p('甲'.repeat(6001)))), /上限/);
});

function tool(files, { version = () => 1, readError } = {}) {
  let definition;
  apply({
    tools: { register: tool => { definition = tool; } },
    workingDirectory: { ensure: async () => '/fixture' },
    fs: {
      async resolve(path, { cwd }) { assert.equal(cwd, '/fixture'); return path; },
      async stat(path) { return files[path] && { type: 'file', version: version(), size: files[path].length }; },
      async readBytes(path, signal, max) { signal.throwIfAborted(); assert(max >= files[path].length); if (readError) throw readError; return files[path]; },
    },
  });
  return definition;
}
const paths = { original: 'original.docx', revised: 'revised.docx' };
const exec = { agent: {}, signal: new AbortController().signal };

test('contract tool diffs a table amount and exposes the same snapshot to the Client', async () => {
  const t = tool({ 'original.docx': fixture(p('付款约定') + table('付款期限为收到有效发票之日起30个自然日。')), 'revised.docx': fixture(p('付款约定') + table('付款期限为收到有效发票之日起45个自然日。')) });
  const result = await t.execute(paths, exec);
  assert.equal(result.status, 'ok');
  assert.equal(result.total, 1);
  assert.equal(result.changes[0].type, 'modified');
  assert.match(result.changes[0].after.location, /单元格 1/);
  assert.match(result.changes[0].before.text, /30/);
  assert.match(result.changes[0].after.text, /45/);
  assert.deepEqual(t.output.presentationMeta(paths, result), { contractDiff: result });
});

test('contract tool returns bounded pages and reports invalid input or changed files', async () => {
  const numbered = Array.from({ length: 50 }, (_, i) => p(`全新附录 ${i}`)).join('');
  const files = { 'original.docx': fixture(p('合同约定')), 'revised.docx': fixture(p('合同约定') + numbered) };
  const t = tool(files);
  const first = await t.execute(paths, exec);
  assert.equal(first.total, 50);
  assert.equal(first.nextOffset, 40);
  const second = await t.execute({ ...paths, offset: first.nextOffset }, exec);
  assert.equal(second.changes.length, 10);
  assert.equal(second.nextOffset, undefined);
  assert.equal((await t.execute({ ...paths, offset: 50 }, exec)).status, 'error');
  assert.equal((await t.execute({ ...paths, original: 'original.pdf' }, exec)).status, 'error');
  let v = 0;
  assert.match((await tool(files, { version: () => ++v }).execute(paths, exec)).message, /文件读取期间发生变化/);
  const denied = tool(files, { readError: new Error('读取权限不足') });
  const error = await denied.execute(paths, exec);
  assert.equal(error.status, 'error');
  assert.deepEqual(denied.output.presentationMeta(paths, error), { contractDiffError: '原版 A读取失败：读取权限不足' });
});
