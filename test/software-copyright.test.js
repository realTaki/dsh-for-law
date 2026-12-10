import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, symlinkSync, unlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { apply } from '../plugins/skills/index.js';

test('routes software copyright registration through the bundled drafting skill', () => {
  const definitions = [];
  apply({ skills: { register: skill => definitions.push(skill) } });
  const skill = definitions.find(definition => definition.name === 'law-drafting');
  assert.ok(skill);
  assert.match(skill.description, /软件著作权登记/);
  assert.match(skill.description, /软著/);
  const route = skill.content.split('\n').find(line => line.includes('软件著作权登记材料') && /\]\([^)]*CATALOG\.md\)/.test(line));
  assert.ok(route, 'drafting entry offers a direct software copyright registration route');
  assert.match(route, /不[^；。]*问[^；。]*要素式/);
  const catalogHref = route.match(/\]\(([^)]*CATALOG\.md)\)/)?.[1];
  assert.ok(catalogHref, 'registration route links the drafting catalog');
  const catalogPath = join(dirname(skill.path), catalogHref);
  const catalog = readFileSync(catalogPath, 'utf8');
  const guideHref = catalog.match(/^\| 软件著作权登记材料 \| \[[^\]]+\]\(([^)]+)\) \| \|$/m)?.[1];
  assert.ok(guideHref, 'catalog links a guide without presenting it as an official form');
  const guidePath = join(dirname(catalogPath), guideHref);
  const guide = readFileSync(guidePath, 'utf8');
  assert.match(guide, /先列收录计划，不直接生成[\s\S]*确认后再输出[\s\S]*重新打开生成的文件/);
  assert.match(guide, /版本、文件范围或截图目标变化时，重新确认/);
  for (const artifact of ['源程序文档', '软件说明书', '界面截图', '申请表字段草稿']) {
    assert.ok(guide.includes(`| ${artifact} |`));
  }
  assert.match(guide, /不把参考插件的分页、补空行或字号当成官方规则/);
  assert.match(guide, /`plan`[\s\S]*`generate`[\s\S]*`verify`/);
  assert.match(guide, /用户确认该版计划和产物后/);
  assert.match(guide, /`plannedPages` 不是实排页数/);
  const resources = dirname(guidePath);
  assert.match(readFileSync(join(resources, 'scripts', 'source_materials.py'), 'utf8'), /locked_pages/);
  assert.match(readFileSync(join(resources, 'scripts', 'source_docx.py'), 'utf8'), /verify_docx/);
  const upstream = readFileSync(join(resources, 'UPSTREAM.md'), 'utf8');
  assert.match(upstream, /不依赖或调用该插件/);
  assert.match(upstream, /MIT License/);
});

const cli = fileURLToPath(new URL('../skills/law-drafting/documents/ordinary/ip-registration/software-copyright/scripts/source_materials.py', import.meta.url));
const configuredPython = process.env.DSH_TEST_PYTHON;
const python = configuredPython ?? 'python3';
const sha256 = bytes => createHash('sha256').update(bytes).digest('hex');

function runPython(args) {
  return spawnSync(python, ['-B', ...args], { encoding: 'utf8', timeout: 20_000 });
}

function checkProcess(result) {
  assert.ifError(result.error);
  assert.equal(result.signal, null, result.stderr);
  assert.equal(typeof result.status, 'number');
}

let pythonProbe;
let docxProbe;
function requirePython(t, { docx = false } = {}) {
  assert.notEqual(python, '', 'DSH_TEST_PYTHON must name a Python executable');
  pythonProbe ??= runPython(['-c', 'pass']);
  if (pythonProbe.error?.code === 'ENOENT' && configuredPython === undefined) {
    t.skip('python3 executable not found');
    return false;
  }
  assert.ok(!pythonProbe.error, `Cannot run ${JSON.stringify(python)}: ${pythonProbe.error?.message}`);
  checkProcess(pythonProbe);
  assert.equal(pythonProbe.status, 0, pythonProbe.stderr);
  if (!docx) return true;

  docxProbe ??= runPython(['-c', `
try:
    import docx
except ModuleNotFoundError as exc:
    if exc.name != 'docx':
        raise
    print('missing-python-docx')
else:
    from docx import Document
    print('ready')
`]);
  checkProcess(docxProbe);
  assert.equal(docxProbe.status, 0, docxProbe.stderr);
  if (docxProbe.stdout.trim() === 'missing-python-docx') {
    t.skip('python-docx is not installed in the test interpreter');
    return false;
  }
  assert.equal(docxProbe.stdout.trim(), 'ready');
  return true;
}

function resultJSON(result) {
  checkProcess(result);
  assert.equal(result.status, 0, `${result.stderr}\n${result.stdout}`);
  return JSON.parse(result.stdout);
}

function rejects(args) {
  const result = runPython([cli, ...args]);
  checkProcess(result);
  assert.notEqual(result.status, 0, `Unexpected success: ${args.join(' ')}\n${result.stdout}`);
}

const aPath = 'src/a.py';
const bPath = 'src/deep/b.js';
const cPath = 'tail.py';
const aLines = ['def first():', '', '\treturn "甲"  ', '# synthetic first four', '# synthetic first five', '# synthetic first six'];
const bLines = ['export const b1 = 1;', '', '// synthetic omitted b3', '// b4', '// b5', '// b6', '// b7', 'const b8 = 8;', ''];
const cLines = ['# 收尾一行', '# 收尾二行'];
const aBytes = `${aLines[0]}\r\n\r\n${aLines[2]}\r${aLines[3]}\n${aLines[4]}\r\n${aLines[5]}\n`;
const bBytes = `${bLines.join('\n')}\n`;
const cBytes = cLines.join('\n');
const span = (path, firstLine, lastLine) => ({ path, firstLine, lastLine });
const excerptPages = [
  [span(aPath, 1, 4)],
  [span(aPath, 5, 6), span(bPath, 1, 2)],
  [span(bPath, 8, 9), span(cPath, 1, 2)],
];

function fixture(t) {
  const temporary = mkdtempSync(join(tmpdir(), 'dsh-software-copyright-'));
  t.after(() => rmSync(temporary, { recursive: true, force: true }));
  const dir = realpathSync(temporary);
  const root = join(dir, 'workspace');
  const put = (rel, contents) => {
    const destination = join(root, rel);
    mkdirSync(dirname(destination), { recursive: true });
    writeFileSync(destination, contents);
    return destination;
  };

  // Create in reverse inventory order and include mixed line endings and real blank lines.
  put(cPath, cBytes);
  put(bPath, bBytes);
  put(aPath, aBytes);
  return { dir, root, put };
}

function planArgs(root, output, {
  includes = ['src', cPath], excludes = [], first = 2, last = 1,
} = {}) {
  return [
    'plan', '--root', root,
    ...includes.flatMap(path => ['--include', path]),
    ...excludes.flatMap(path => ['--exclude', path]),
    '--software-name', '合成演示', '--version', 'V1.0', '--revision', 'fixture-r1',
    '--lines-per-page', '4', '--first-pages', String(first), '--last-pages', String(last),
    '--output', output,
  ];
}

function createPlan(f, name = 'plan.json', options) {
  const path = join(f.dir, name);
  const response = resultJSON(runPython([cli, ...planArgs(f.root, path, options)]));
  const bytes = readFileSync(path);
  assert.equal(response.plan, path);
  assert.equal(response.approvalSha256, sha256(bytes));
  return { path, bytes, plan: JSON.parse(bytes), response };
}

function approvedArgs(command, p, path, hash = p.response.approvalSha256) {
  return [command, '--plan', p.path, '--approved-sha256', hash, command === 'generate' ? '--output' : '--document', path];
}

function assertNoOutput(args, output) {
  rejects(args);
  assert.equal(existsSync(output), false, `Failure left an output at ${output}`);
}

function wrongHash({ response }) {
  return `${response.approvalSha256[0] === '0' ? '1' : '0'}${response.approvalSha256.slice(1)}`;
}

test('software copyright plan deterministically inventories scoped paths and locks literal line excerpts', t => {
  if (!requirePython(t)) return;
  const f = fixture(t);
  f.put('outside-includes.py', '# not included\n');
  f.put('src/excluded.py', '# explicitly excluded\n');
  f.put('src/invalid.py', Buffer.from([0xc3, 0x28]));
  f.put('src/empty.py', '');
  f.put('src/image.png', 'not source\n');
  const outside = join(f.dir, 'outside-root.py');
  writeFileSync(outside, '# symlink must not be followed\n');
  symlinkSync(outside, join(f.root, 'src/link.py'));

  const includes = ['src', 'src/deep', cPath];
  const excludes = ['src/excluded.py'];
  const first = createPlan(f, 'plan-first.json', { includes, excludes });
  const second = createPlan(f, 'plan-second.json', { includes, excludes });
  assert.deepEqual(first.bytes, second.bytes);
  const reordered = createPlan(f, 'plan-reordered.json', { includes: [...includes].reverse(), excludes });
  assert.deepEqual(reordered.plan.files.map(file => file.path), [cPath, bPath, aPath]);
  assert.deepEqual(first.plan.files.map(({ path, lines, sha256 }) => ({ path, lines, sha256 })), [
    { path: aPath, lines: 6, sha256: sha256(aBytes) },
    { path: bPath, lines: 9, sha256: sha256(bBytes) },
    { path: cPath, lines: 2, sha256: sha256(cBytes) },
  ]);
  assert.deepEqual(first.plan.skipped.map(({ path, reason }) => [path, reason]).sort(), [
    ['src/empty.py', 'empty'],
    ['src/excluded.py', 'excluded'],
    ['src/image.png', 'unsupported-extension'],
    ['src/invalid.py', 'invalid-text'],
    ['src/link.py', 'symlink'],
  ]);
  const { inventoryLines, selectedLines, plannedPages, skipped } = first.response;
  assert.deepEqual({ inventoryLines, selectedLines, plannedPages, skipped }, { inventoryLines: 17, selectedLines: 12, plannedPages: 3, skipped: 5 });
  assert.deepEqual(first.plan.pages, excerptPages);
  const serialized = JSON.stringify(first.plan);
  for (const line of [...aLines, ...bLines, ...cLines].filter(Boolean)) {
    assert.ok(!serialized.includes(JSON.stringify(line).slice(1, -1)), `Plan contains source text ${JSON.stringify(line)}`);
  }
});

test('software copyright plan emits whole short inventories without padding or duplicating the ends', t => {
  if (!requirePython(t)) return;
  const f = fixture(t);
  const { plan, response } = createPlan(f, 'full.json', { first: 3, last: 2 });
  assert.equal(response.inventoryLines, 17);
  assert.equal(response.selectedLines, 17);
  assert.equal(response.plannedPages, 5);
  assert.deepEqual(plan.pages, [
    ...excerptPages.slice(0, 2),
    [span(bPath, 3, 6)],
    [span(bPath, 7, 9), span(cPath, 1, 1)],
    [span(cPath, 2, 2)],
  ]);
});

test('software copyright plan rejects an include that escapes the root and leaves no plan', t => {
  if (!requirePython(t)) return;
  const f = fixture(t);
  writeFileSync(join(f.dir, 'outside-root.py'), '# outside synthetic source root\n');
  const output = join(f.dir, 'rejected.json');
  assertNoOutput(planArgs(f.root, output, { includes: ['src', '../outside-root.py'] }), output);
});

test('software copyright DOCX uses only approved lines and verifies structure but not rendered layout', t => {
  if (!requirePython(t, { docx: true })) return;
  const f = fixture(t);
  const p = createPlan(f);
  f.put('src/00-new.py', '# new source must not be picked up after planning\n');
  const output = join(f.dir, 'source.docx');
  resultJSON(runPython([cli, ...approvedArgs('generate', p, output)]));

  const content = resultJSON(runPython(['-c', `
import json, sys
from docx import Document

document = Document(sys.argv[1])
print(json.dumps({
    'lines': [paragraph.text for paragraph in document.paragraphs],
    'pageStarts': [i for i, paragraph in enumerate(document.paragraphs) if paragraph.paragraph_format.page_break_before],
}))
`, output]));
  assert.deepEqual(content, {
    lines: [...aLines, ...bLines.slice(0, 2), ...bLines.slice(7), ...cLines],
    pageStarts: [4, 8],
  });

  const report = resultJSON(runPython([cli, ...approvedArgs('verify', p, output)]));
  assert.equal(report.plannedPages, 3);
  assert.deepEqual(report.linesPerPlannedPage, [4, 4, 4]);
  assert.equal(report.structureVerified, true);
  assert.equal(report.renderedLayoutVerified, false);
  assert.ok(Array.isArray(report.layoutWarnings) && report.layoutWarnings.every(warning => typeof warning === 'string'));
  rejects(approvedArgs('verify', p, output, wrongHash(p)));
});

test('software copyright DOCX generation refuses unapproved plans, source changes, symlink substitution, and overwrite', t => {
  if (!requirePython(t, { docx: true })) return;
  const f = fixture(t);
  const p = createPlan(f);
  const output = join(f.dir, 'source.docx');
  const generate = approvedArgs('generate', p, output);
  assertNoOutput(approvedArgs('generate', p, output, wrongHash(p)), output);

  writeFileSync(p.path, Buffer.concat([p.bytes, Buffer.from('\n')]));
  assertNoOutput(generate, output);
  writeFileSync(p.path, p.bytes);

  // Not part of either excerpt; the whole inventoried source file must still be locked.
  f.put(bPath, bBytes.replace('omitted b3', 'omitted B3'));
  assertNoOutput(generate, output);
  f.put(bPath, bBytes);

  const locked = join(f.root, aPath);
  const sameBytes = join(f.dir, 'byte-identical.py');
  writeFileSync(sameBytes, aBytes);
  unlinkSync(locked);
  symlinkSync(sameBytes, locked);
  assertNoOutput(generate, output);
  unlinkSync(locked);
  f.put(aPath, aBytes);

  const existing = Buffer.from('pre-existing output');
  writeFileSync(output, existing);
  rejects(generate);
  assert.deepEqual(readFileSync(output), existing);
});

test('software copyright DOCX verification rejects same-size text edits, moved page breaks, and changed source', t => {
  if (!requirePython(t, { docx: true })) return;
  const f = fixture(t);
  const p = createPlan(f);
  const original = join(f.dir, 'source.docx');
  const edited = join(f.dir, 'edited.docx');
  const movedBreak = join(f.dir, 'moved-break.docx');
  resultJSON(runPython([cli, ...approvedArgs('generate', p, original)]));
  resultJSON(runPython([cli, ...approvedArgs('verify', p, original)]));

  const edits = runPython(['-c', `
import sys
from docx import Document

original, text_edit, break_edit = sys.argv[1:]
doc = Document(original)
updated, = [run for run in doc.paragraphs[2].runs if '甲' in run.text]
updated.text = updated.text.replace('甲', '乙')
doc.save(text_edit)

doc = Document(original)
assert doc.paragraphs[4].paragraph_format.page_break_before
assert not doc.paragraphs[5].paragraph_format.page_break_before
doc.paragraphs[4].paragraph_format.page_break_before = None
doc.paragraphs[5].paragraph_format.page_break_before = True
doc.save(break_edit)
`, original, edited, movedBreak]);
  checkProcess(edits);
  assert.equal(edits.status, 0, edits.stderr);

  rejects(approvedArgs('verify', p, edited));
  rejects(approvedArgs('verify', p, movedBreak));
  f.put(aPath, aBytes.replace('甲', '乙'));
  rejects(approvedArgs('verify', p, original));
});
