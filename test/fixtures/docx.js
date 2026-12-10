import { crc32, deflateRawSync } from 'node:zlib';

const wrapper = body => `<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${body}</w:body></w:document>`;
export const p = text => `<w:p><w:r><w:t>${text}</w:t></w:r></w:p>`;
export const table = text => `<w:tbl><w:tr><w:tc>${p(text)}</w:tc></w:tr></w:tbl>`;
export function fixture(body, extra = {}) {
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
