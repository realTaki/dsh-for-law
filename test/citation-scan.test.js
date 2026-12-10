import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtemp, readFile, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createLocalCorpus } from '../plugins/research/local.js';
import { scanCitations } from '../skills/law-research/scripts/citation-scan.mjs';

const corpus = createLocalCorpus();
const run = (text, inputCorpus = corpus) => scanCitations([{file:'文稿.md',text}], {corpus:inputCorpus});

test('scans against the actual corpus without elevating a local hit to verification', async () => {
  const r = await run('根据《合同法》第六十条。\r\n另据民法典第５０９条及第五百一十条。\n《民法典》第一千三百条。\n法释〔2020〕26号；（2024）京0105民初123号。');
  assert.deepEqual(r.items.map((i) => i.status), ['version','local-match','number','unverified','case']);
  assert.ok(r.items.every((i) => i.stage === 'local' && !i.source));
  assert.equal(r.items[1].citation, '民法典第５０９条及第五百一十条');
  assert.equal(r.items[1].location, '第 2 行 · 第 3 字符');
  assert.match(r.items[1].note, /未核验/);
});

test('keeps distinct same-line citations, prioritizes ambiguous versions, and keeps range endpoints pending', async () => {
  const r = await run('《公司法》第一条；《民法典》第一条至第三条；《民法典》第一条；《民法典》第一条。');
  assert.deepEqual(r.items.map((i) => i.status), ['version','number','local-match','local-match']);
  assert.match(r.items[1].note, /端点/);
  assert.ok(r.items[3].contextOffset > r.items[2].contextOffset);
});

test('matches actual headings including suffix, not body mentions, with a nested title', async () => {
  const corpus = {exactSeedTitles: async (title) => title === '关于《测试法》的解释' ? [{text:'- 第十条　此处提到第十一条。\n- 第十条之一　举例。'}] : []};
  const r = await run('《关于《测试法》的解释》第十条之一。\n《关于《测试法》的解释》第十条之二。\n《关于《测试法》的解释》第十一条。', corpus);
  assert.deepEqual(r.items.map((i) => i.status), ['local-match','number','number']);
});

test('distinguishes unavailable corpus and absent titles', async () => {
  const text = '《不存在的法》第三条';
  assert.match((await run(text, {exactSeedTitles: async () => undefined})).items[0].note, /不可用/);
  assert.match((await run(text)).items[0].note, /未按标题命中/);
});

test('CLI writes review HTML once and rejects unsupported or linked files', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'citation-scan-'));
  try {
    const cli = fileURLToPath(new URL('../skills/law-research/scripts/citation-scan.mjs', import.meta.url));
    const input = join(dir, '诉状.md'), output = join(dir, '报告.html'), linked = join(dir, 'linked.md');
    await writeFile(input, '依照《民法典》第五百零九条。');
    await symlink(input, linked);
    const call = (output, ...input) => spawnSync(process.execPath, [cli, '--output', output, '--', ...input], {encoding:'utf8'});
    const result = call(output, input);
    assert.equal(result.status, 0, result.stderr);
    assert.equal(JSON.parse(result.stdout).localMatches, 1);
    assert.match(await readFile(output,'utf8'), /<mark>《民法典》第五百零九条<\/mark>/);
    assert.equal(await readFile(input,'utf8'), '依照《民法典》第五百零九条。');
    assert.equal(call(output, input).status, 1);
    assert.equal(call(join(dir,'no.html'), linked).status, 1);
    assert.equal(call(join(dir,'no.html'), join(dir,'文件.pdf')).status, 1);
  } finally { await rm(dir, { recursive:true, force:true }); }
});
