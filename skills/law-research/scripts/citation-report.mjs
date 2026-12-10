import { readFile, writeFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';

const states = new Map([
  ['version', ['版本待核', 'warn']], ['number', ['条号待核', 'warn']],
  ['case', ['案号待核', 'warn']], ['unverified', ['待核', 'warn']],
  ['mismatch', ['与原文不符', 'error']], ['partial', ['仅部分核实', 'warn']],
  ['local-match', ['本地索引命中', 'quiet']], ['supported', ['原文支持', 'ok']],
]);
const escape = (s) => s.replace(/[&<>"']/gu, (c) => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const isText = (s) => typeof s === 'string' && !!s.trim();
const quiet = (item) => item.status === 'local-match' || item.status === 'supported';
const sourced = (item) => item.stage === 'source';

function check(item, i) {
  if (!item || ![item.file, item.location, item.citation, item.context, item.note].every(isText) ||
      !states.has(item.status) || !['local', 'source'].includes(item.stage) ||
      (item.stage === 'local' && ['mismatch', 'partial', 'supported'].includes(item.status)) ||
      (sourced(item) && (!isText(item.source) || item.status === 'local-match'))) {
    throw new TypeError(`Invalid citation report entry #${i + 1}`);
  }
}
function entry(item, i) {
  const [label, tone] = states.get(item.status);
  const start = Number.isSafeInteger(item.contextOffset) && item.contextOffset >= 0 && item.context.startsWith(item.citation, item.contextOffset)
    ? item.contextOffset : item.context.indexOf(item.citation);
  const end = start + item.citation.length;
  const excerpt = start < 0 ? escape(item.context) :
    `${escape(item.context.slice(0, start))}<mark>${escape(item.citation)}</mark>${escape(item.context.slice(end))}`;
  return `<article class="entry ${tone}" aria-labelledby="item-${i}">
    <header class="hunk"><span class="anchor">@@</span><h3 id="item-${i}">${escape(item.file)} · ${escape(item.location)}</h3><span class="badge">${label}</span></header>
    <div class="excerpt"><span class="gutter" aria-hidden="true">│</span><div>${excerpt}${start < 0 ? `<div class="citation">原引用：<mark>${escape(item.citation)}</mark></div>` : ''}</div></div>
    <div class="review"><span class="stage">${sourced(item) ? '已回读来源' : '本地初筛'}</span><p>${escape(item.note)}</p>${sourced(item) ? `<p class="source">依据：${escape(item.source)}</p>` : ''}</div>
  </article>`;
}

export function renderCitationReport(report) {
  if (!report || !isText(report.title) || !Array.isArray(report.items)) throw new TypeError('Invalid citation report');
  report.items.forEach(check);
  const issues = [], matches = [];
  for (const [i, item] of report.items.entries()) (quiet(item) ? matches : issues).push(entry(item, i + 1));
  const totals = [report.items.length, issues.length, report.items.filter(sourced).length];
  return `<!doctype html>
<html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'">
<title>${escape(report.title)}</title>
<style>
:root{color-scheme:light dark;--canvas:#f4f6f8;--surface:#fff;--ink:#18253a;--muted:#506277;--border:#dbe2ea;--rail:#edf1f7;--accent:#334f9c;--warn:#81500b;--warn-bg:#fff1d7;--error:#9b2f47;--error-bg:#fbe8ed;--ok:#176649;--ok-bg:#e4f3ed}
@media(prefers-color-scheme:dark){:root{--canvas:#121820;--surface:#1a222d;--ink:#e7edf7;--muted:#adbbcf;--border:#334152;--rail:#222f42;--accent:#b4c7ff;--warn:#ffda90;--warn-bg:#463514;--error:#f8b1bf;--error-bg:#4b2632;--ok:#a0dfc5;--ok-bg:#203e34}}
*{box-sizing:border-box}body{margin:0;background:var(--canvas);color:var(--ink);font:14px/1.6 system-ui,-apple-system,"PingFang SC",sans-serif}main{max-width:900px;margin:auto;padding:clamp(10px,3vw,32px)}h1,h2,h3,p{margin:0}h1{font-size:clamp(23px,5vw,34px);line-height:1.18;overflow-wrap:anywhere}h2{font-size:16px}.hero,.entry,details{background:var(--surface);border:1px solid var(--border);border-radius:12px}.hero{padding:clamp(13px,4vw,26px);border-top:3px solid var(--accent)}.kicker{color:var(--accent);font-size:11px;font-weight:750;letter-spacing:.13em;margin-bottom:6px}.intro{color:var(--muted);margin-top:8px}.metrics{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px;margin:16px 0 0}.metric{padding:8px;background:var(--canvas);border-radius:8px;min-width:0}.metric dt{color:var(--muted);font-size:11px}.metric dd{margin:0;font-size:22px;font-weight:750;font-variant-numeric:tabular-nums}.metric:nth-child(2) dd{color:var(--warn)}.section-title{margin:20px 0 8px}.entry{margin:0 0 9px;overflow:hidden}.hunk{display:flex;align-items:center;gap:8px;flex-wrap:wrap;background:var(--rail);padding:8px 11px;border-bottom:1px solid var(--border)}.anchor{color:var(--accent);font:700 12px ui-monospace,monospace}.hunk h3{min-width:0;flex:1 1 145px;overflow-wrap:anywhere;font-size:13px}.badge,.stage{font-size:11px;font-weight:700;border-radius:6px;padding:2px 6px;background:var(--rail);color:var(--accent)}.warn .badge{background:var(--warn-bg);color:var(--warn)}.error .badge{background:var(--error-bg);color:var(--error)}.ok .badge{background:var(--ok-bg);color:var(--ok)}.excerpt{display:grid;grid-template-columns:12px minmax(0,1fr);gap:6px;padding:9px 11px;border-bottom:1px solid var(--border);white-space:pre-wrap;overflow-wrap:anywhere}.gutter{color:var(--muted)}mark{background:var(--warn-bg);color:var(--warn);border-bottom:1px solid currentColor;padding:0 2px}.review{padding:8px 11px 10px;overflow-wrap:anywhere}.review p{margin-top:4px}.source,.foot,.empty{color:var(--muted)}details{padding:8px 11px;margin-top:12px}details[open] summary{margin-bottom:9px}summary{cursor:pointer;font-weight:650}.foot{margin-top:14px;font-size:12px}
</style></head><body><main>
<header class="hero"><p class="kicker">LAW RESEARCH / 引用审阅${report.demo === true ? ' · 虚构样稿' : ''}</p><h1>${escape(report.title)}</h1>
<p class="intro">按文稿位置复核引用。高亮表示原文中的引用位置，不代表已更改原稿。</p><dl class="metrics">${['列入报告', '问题与待复核', '已回读来源'].map((label,i) => `<div class="metric"><dt>${label}</dt><dd>${totals[i]}</dd></div>`).join('')}</dl></header>
<section aria-labelledby="issues"><h2 class="section-title" id="issues">问题与待复核</h2>${issues.join('\n') || '<p class="empty">报告未列出问题；不等于所有引用已核实。</p>'}</section>
${matches.length ? `<details><summary>其他结果 · ${matches.length} 处</summary>${matches.join('\n')}</details>` : ''}
<p class="foot">本地命中不代表现行有效或适用于本案；正式引用前，应核对权威原文及相关时点。</p>
</main></body></html>`;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [, , input, output] = process.argv;
  if (!input || !output || process.argv.length !== 4 || !output.endsWith('.html')) {
    console.error('Usage: node citation-report.mjs <report.json> <new-report.html>');
    process.exitCode = 2;
  } else {
    const report = JSON.parse(await readFile(input, 'utf8'));
    await writeFile(output, renderCitationReport(report), { flag: 'wx', mode: 0o600 });
  }
}
