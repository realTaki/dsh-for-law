import { createReadStream, constants } from 'node:fs';
import { mkdir, open, readdir, rename, unlink, writeFile } from 'node:fs/promises';
import { pipeline } from 'node:stream/promises';
import { Writable } from 'node:stream';
import { createGunzip } from 'node:zlib';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';

const defaultSeed = new URL('../../corpus/laws.jsonl.gz', import.meta.url);
const safeId = /^[a-f0-9]{32}$/i;
const cacheFile = /^[a-f0-9]{32}\.json$/i;
const maxFileBytes = 16 * 1024 * 1024;
const maxSeedBytes = 96 * 1024 * 1024;

export function normalizeKeyword(text) {
  return text.normalize('NFKC').toLowerCase().replace(/[\s《》〈〉]/gu, '');
}

function isRecord(value) {
  return value && safeId.test(value.id) && typeof value.title === 'string' &&
    value.title.trim() && typeof value.text === 'string' && value.text.trim();
}

async function readSeed(file) {
  const records = new Map();
  let remaining = '', bytes = 0;
  const add = (line) => {
    if (!line.trim()) return;
    const data = JSON.parse(line);
    if (!isRecord(data) || typeof data.sourcePath !== 'string') throw new Error('Invalid seed record');
    records.set(data.id, { ...data, source: 'bundled_text', titleKey: normalizeKeyword(data.title) });
  };
  await pipeline(createReadStream(file), createGunzip().setEncoding('utf8'), new Writable({
    decodeStrings: false,
    write(chunk, _encoding, callback) {
      try {
        bytes += Buffer.byteLength(chunk);
        if (bytes > maxSeedBytes) throw new Error('Seed corpus exceeds size limit');
        const lines = (remaining + chunk).split('\n');
        remaining = lines.pop();
        for (const line of lines) add(line);
        callback();
      } catch (error) { callback(error); }
    },
    final(callback) {
      try { add(remaining); callback(); } catch (error) { callback(error); }
    },
    defaultEncoding: 'utf8',
  }).setDefaultEncoding('utf8'));
  return records;
}

async function readCached(directory, id) {
  if (!directory || !safeId.test(id)) return undefined;
  let file;
  try {
    file = await open(join(directory, `${id}.json`), constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
    const stat = await file.stat();
    if (!stat.isFile() || stat.size > maxFileBytes) return undefined;
    const value = JSON.parse(await file.readFile('utf8'));
    if (!isRecord(value) || value.id !== id || !Number.isFinite(Date.parse(value.fetchedAt))) return undefined;
    return { ...value, source: 'official_cache', titleKey: normalizeKeyword(value.title) };
  } catch {
    return undefined;
  } finally {
    await file?.close();
  }
}

export function createLocalCorpus({ directory, seedFile = defaultSeed } = {}) {
  let seedPromise;
  const seed = () => seedPromise ??= readSeed(seedFile).catch(() => undefined);
  let titleIndexPromise;
  return {
    async exactSeedTitles(title) {
      const index = await (titleIndexPromise ??= seed().then((records) => {
        if (!records) return undefined;
        const titles = new Map();
        for (const record of records.values()) {
          const alias = record.titleKey.replace(/^中华人民共和国/u, '');
          for (const key of new Set([record.titleKey, alias])) {
            if (!key) continue;
            if (!titles.has(key)) titles.set(key, []);
            titles.get(key).push(record);
          }
        }
        return titles;
      }));
      return index?.get(normalizeKeyword(title))?.slice() ?? (index ? [] : undefined);
    },
    async save(hit, text, fetchedAt = new Date().toISOString()) {
      const record = { ...hit, text, fetchedAt };
      if (!directory || !isRecord(record)) return false;
      const json = JSON.stringify(record);
      if (Buffer.byteLength(json) > maxFileBytes) return false;
      let temporary;
      try {
        await mkdir(directory, { recursive: true, mode: 0o700 });
        temporary = join(directory, `.${randomUUID()}.tmp`);
        await writeFile(temporary, json, { flag: 'wx', mode: 0o600 });
        await rename(temporary, join(directory, `${record.id}.json`));
        return true;
      } catch {
        if (temporary) await unlink(temporary).catch(() => {});
        return false;
      }
    },
    async get(id) {
      const record = await readCached(directory, id);
      return record ?? (await seed())?.get(id);
    },
    async search(keyword, limit, signal) {
      const needle = normalizeKeyword(keyword);
      if (!needle) return { matches: [], available: true };
      const snapshot = await seed();
      let entries = [];
      let cacheAvailable = true;
      if (directory) {
        try { entries = (await readdir(directory)).filter((entry) => cacheFile.test(entry)); }
        catch (error) { cacheAvailable = error.code === 'ENOENT'; }
      }
      const cachedIds = new Set();
      const matches = [];
      const consider = (record) => {
        const title = record.titleKey;
        let score = title === needle ? 30 : title.includes(needle) ? 20 : 0;
        const position = record.text.indexOf(keyword);
        if (!score && position < 0) return;
        if (record.source === 'official_cache') score += 1;
        const validity = record.validity ?? record.status;
        if (record.versionStatus !== 'historical' && !['已修改', '已废止', '失效', '尚未生效'].includes(validity)) {
          score += validity === '有效' ? 4 : 2;
        }
        matches.push({ record, position: Math.max(position, 0), score });
      };
      for (const name of entries) {
        signal?.throwIfAborted();
        const record = await readCached(directory, name.slice(0, -5));
        if (!record) continue;
        cachedIds.add(record.id);
        consider(record);
      }
      for (const record of snapshot?.values() ?? []) {
        if (!cachedIds.has(record.id)) consider(record);
      }
      matches.sort((a, b) => b.score - a.score || a.record.id.localeCompare(b.record.id));
      return { matches: matches.slice(0, limit), available: Boolean(snapshot) && cacheAvailable };
    },
  };
}
