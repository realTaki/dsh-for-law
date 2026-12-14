#!/usr/bin/env node
/** 诉讼可视化 CLI：将案件 JSON 渲染为离线可打印单文件 HTML（零依赖） */
import { readFileSync, writeFileSync } from 'node:fs';
import { basename, extname, join } from 'node:path';
import { renderHtml } from './render.mjs';

const argv = process.argv.slice(2);
const has = (f) => argv.includes(f);
const opt = (f, d) => { const i = argv.indexOf(f); return i >= 0 ? argv[i + 1] : d; };

if (has('--help') || has('-h') || argv.length === 0) {
  console.log(`诉讼可视化单文件 HTML 渲染器
用法：
  node render_litigation_viz.mjs <case.json> [-o 输出.html]
  node render_litigation_viz.mjs --demo [-o 输出.html]`);
  process.exit(0);
}

let data;
if (has('--demo')) {
  data = JSON.parse(readFileSync(join(import.meta.dirname, '..', 'templates', 'sample-case.json'), 'utf8'));
} else {
  const file = argv.find((x) => !x.startsWith('-') && extname(x) === '.json') || argv[0];
  if (!file || !file.endsWith('.json')) {
    console.error('请提供 .json 文件路径，或使用 --demo');
    process.exit(2);
  }
  data = JSON.parse(readFileSync(file, 'utf8'));
}

const out = opt('-o', opt('--out', join(process.cwd(), (data.title || basename('case')) + '-诉讼可视化.html')));
writeFileSync(out, renderHtml(data), 'utf8');
console.log('已生成：' + out);
