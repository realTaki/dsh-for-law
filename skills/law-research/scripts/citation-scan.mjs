import { constants } from 'node:fs';
import { open, writeFile } from 'node:fs/promises';
import { basename, extname, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { createLocalCorpus } from '../../../plugins/research/local.js';
import { renderCitationReport } from './citation-report.mjs';

const digits = '0-9０-９零〇一二两三四五六七八九十百千万';
const ordinal = String.raw`第[ \t　]*([${digits}]{1,12})[ \t　]*条(?:[ \t　]*之[ \t　]*([${digits}]{1,8}))?`;
const shortNames = '民法典|合同法|婚姻法|物权法|侵权责任法|劳动合同法|刑法|民事诉讼法|刑事诉讼法|行政诉讼法';
const law = String.raw`(?:《((?:[^《》\r\n]|《[^《》\r\n]{1,160}》){1,160})》|(?<![A-Za-z0-9《])((?:中华人民共和国)?(?:${shortNames})))[ \t　]*${ordinal}`;
const continuation = String.raw`[ \t　]*([、，,]|及|和|至|到|[-—～])[ \t　]*${ordinal}`;
const documentNo = String.raw`(?:法释|法发)[ \t　]*[〔\[［【（(][0-9０-９]{4}[〕\]］】）)][ \t　]*[0-9０-９]{1,6}[ \t　]*号`;
const caseNo = String.raw`[（(][0-9０-９]{4}[）)][ \t　]*[\p{Script=Han}0-9０-９]{1,16}?(?:民初|民终|民再|民申|刑初|刑终|刑再|行初|行终|行再|行申|执恢|执异|执复|执)[ \t　]*[0-9０-９]{1,10}[ \t　]*号`;
const headings = new RegExp(String.raw`^[ \t　]*(?:[-*+]\s+|#{1,6}\s+)?(?:\*\*)?${ordinal}(?=$|[\s*：:])`, 'u');
const numbers = new Map(Array.from('零一二三四五六七八九', (c, i) => [c, i]));
numbers.set('〇', 0); numbers.set('两', 2);
const units = new Map([['十', 10], ['百', 100], ['千', 1000]]);
const maxFileBytes = 2 * 1024 * 1024;
const maxFiles = 20;
const maxItems = 2000;

function number(text) {
  const normalized = text.normalize('NFKC');
  if (/^[0-9]+$/u.test(normalized)) return Number(normalized) || undefined;
  if (Array.from(normalized).every((c) => numbers.has(c))) return Number(Array.from(normalized, (c) => numbers.get(c)).join('')) || undefined;
  if (!/^(?:[一二两三四五六七八九]千)?(?:[零〇]?[一二两三四五六七八九]百)?(?:[零〇]?[一二两三四五六七八九]?十)?(?:[零〇]?[一二两三四五六七八九])?$/u.test(normalized)) return undefined;
  let sum = 0, digit = 0;
  for (const c of normalized) {
    if (numbers.has(c)) digit = numbers.get(c);
    else { sum += (digit || 1) * units.get(c); digit = 0; }
  }
  return sum + digit || undefined;
}

function articleKey(main, suffix) {
  const base = number(main), extra = suffix && number(suffix);
  if (!base || (suffix && !extra)) return undefined;
  return extra ? `${base}-${extra}` : `${base}`;
}

function articleIndex(record) {
  const keys = new Set();
  for (const line of record.text.split(/\r\n|\n|\r/u)) {
    const match = headings.exec(line);
    const key = match && articleKey(match[1], match[2]);
    if (key) keys.add(key);
  }
  return keys;
}

async function classify(title, ordinals, corpus, indexes) {
  const records = await corpus.exactSeedTitles(title);
  if (!records) return ['unverified', '随包法规正文不可用，无法执行本地比对。'];
  if (!records.length) return ['unverified', '随包法规正文未按标题命中；可能是简称、收录范围或版本差异，需回源查证。'];
  const historical = (r) => r.versionStatus === 'historical' || ['已修改', '已废止', '失效', '尚未生效'].includes(r.status);
  if (records.length > 1 || historical(records[0])) return ['version', '随包正文存在多个候选，或该文本的状态/版本有提示；按涉案时点核对官方版本，不自动替换旧法。'];
  const keys = ordinals.map(([main, suffix]) => articleKey(main, suffix));
  const record = records[0];
  if (!indexes.has(record)) indexes.set(record, articleIndex(record));
  const index = indexes.get(record);
  if (keys.every((key) => key && index.has(key))) return ['local-match', '随包正文中识别到所列条号；未核验现行效力、正文引述或本案适用性。'];
  return ['number', '随包正文中未识别到全部所列条号，可能是条号、版本或正文格式差异；请核对官方原文。'];
}

export async function scanCitations(documents, { corpus = createLocalCorpus() } = {}) {
  const items = [], indexes = new Map();
  for (const { file, text } of documents) {
    for (const [lineIndex, line] of text.split(/\r\n|\n|\r/u).entries()) {
      const references = new RegExp(`${law}|(${documentNo})|(${caseNo})`, 'gu');
      const nextOrdinal = new RegExp(continuation, 'uy');
      let hit;
      while ((hit = references.exec(line))) {
        if (items.length >= maxItems) throw new Error(`引用候选超过 ${maxItems} 处，请分批扫描。`);
        let [citation, full, short, main, suffix, doc] = hit;
        let verdict;
        if (full || short) {
          const ordinals = [[main, suffix]];
          let follower, range = false;
          while (ordinals.length < 32 && (nextOrdinal.lastIndex = references.lastIndex, follower = nextOrdinal.exec(line))) {
            range ||= /^[至到—～-]$/u.test(follower[1]);
            ordinals.push([follower[2], follower[3]]);
            citation += follower[0];
            references.lastIndex = nextOrdinal.lastIndex;
          }
          verdict = await classify(full || short, ordinals, corpus, indexes);
          if (range && verdict[0] === 'local-match') verdict = ['number', '仅比对范围端点，未逐条核验所列范围；请核对官方原文。'];
        } else {
          verdict = doc ? ['unverified', '仅识别到司法文件文号，需回源确认文件、版本与引用内容。'] :
            ['case', '仅识别到案号格式；需回源核实是否存在，并检查判决理由是否支持引用。'];
        }
        const start = Math.max(0, hit.index - 85), end = Math.min(line.length, references.lastIndex + 85);
        items.push({ file, location: `第 ${lineIndex + 1} 行 · 第 ${Array.from(line.slice(0, hit.index)).length + 1} 字符`, citation,
          context: `${start ? '…' : ''}${line.slice(start, end)}${end < line.length ? '…' : ''}`,
          contextOffset: hit.index - start + (start ? 1 : 0),
          status: verdict[0], stage: 'local', note: verdict[1] });
      }
    }
  }
  return { title: '文稿引用 · 批量初筛', items };
}

async function readDocument(path) {
  if (!['.md', '.txt'].includes(extname(path).toLowerCase())) throw new Error(`只接受 .md 或 .txt：${basename(path)}`);
  const file = await open(path, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
  try {
    const stat = await file.stat();
    if (!stat.isFile() || stat.size > maxFileBytes) throw new Error(`输入必须为不超过 2 MiB 的普通文件：${basename(path)}`);
    const bytes = Buffer.alloc(Math.min(stat.size + 1, maxFileBytes + 1));
    let offset = 0;
    while (offset < bytes.length) {
      const { bytesRead } = await file.read(bytes, offset, bytes.length - offset, null);
      if (!bytesRead) break;
      offset += bytesRead;
    }
    if (offset !== stat.size) throw new Error(`读取期间文件大小发生变化：${basename(path)}`);
    const text = new TextDecoder('utf-8', { fatal: true }).decode(bytes.subarray(0, offset));
    if (text.includes('\0')) throw new Error(`输入不是纯文本：${basename(path)}`);
    return text;
  } finally { await file.close(); }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const [, , option, output, separator, ...paths] = process.argv;
    const uniquePaths = new Set(paths.map((p) => resolve(p)));
    if (option !== '--output' || !['.html', '.json'].includes(extname(output ?? '')) || separator !== '--' || !paths.length || paths.length > maxFiles || uniquePaths.size !== paths.length) {
      throw new Error('用法：node citation-scan.mjs --output <新报告.html 或 .json> -- <文稿.md 或文稿.txt> [更多文稿]（最多 20 个不重复文件）');
    }
    const counts = new Map();
    for (const path of paths) { const name = basename(path); counts.set(name, (counts.get(name) ?? 0) + 1); }
    const documents = [];
    for (const [i, path] of paths.entries()) {
      const name = basename(path);
      documents.push({ file: counts.get(name) > 1 ? `${name}（输入 ${i + 1}）` : name, text: await readDocument(path) });
    }
    const report = await scanCitations(documents);
    const content = extname(output) === '.json' ? `${JSON.stringify(report, null, 2)}\n` : renderCitationReport(report);
    await writeFile(output, content, { flag: 'wx', mode: 0o600 });
    console.log(JSON.stringify({ files: documents.length, candidates: report.items.length, localMatches: report.items.filter((item) => item.status === 'local-match').length, output }));
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
