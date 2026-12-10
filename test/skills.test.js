import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { apply } from '../plugins/skills/index.js';

const definitions = [];
apply({ skills: { register: skill => definitions.push(skill) } });

function checkDefinition(name) {
  const skill = definitions.find(skill => skill.name === name);
  assert.ok(skill);
  assert.equal(skill.source, 'bundled');
  assert.equal(skill.resourceBase.kind, 'directory');
  assert.equal(skill.path, join(skill.resourceBase.path, 'SKILL.md'));
  assert.ok(readFileSync(skill.path, 'utf8').trimEnd().endsWith(skill.content));
  return skill;
}

test('registers ten product skills, family consultation and shared research', () => {
  assert.deepEqual(definitions.map(skill => skill.name), [
    'law-data-sources', 'law-consultation', 'law-family-consultation', 'law-similar-case-analysis',
    'law-contract-version-review', 'law-contract-review', 'law-template-review',
    'law-supplemental-agreement-review', 'law-policy-review', 'law-legal-opinion',
    'cn-document-drafting', 'law-research',
  ]);
  for (const { name } of definitions) checkDefinition(name);
  assert.match(checkDefinition('law-data-sources').content, /不在对话中索取密钥/);
  assert.match(checkDefinition('law-similar-case-analysis').content, /`law-research`/);
  const skill = checkDefinition('law-contract-version-review');
  assert.match(skill.content, /未完成（试用）/);
  assert.match(skill.content, /`law_lookup`/);
});

test('consultation routes to family, research and formal opinion and ships report resources', () => {
  const skill = checkDefinition('law-consultation');
  for (const route of ['law-family-consultation', 'law-research', 'law-legal-opinion']) {
    assert.match(skill.content, new RegExp('`' + route + '`'));
  }
  assert.match(skill.content, /离线要求覆盖所有在线检索/);
  const readResource = path => {
    assert.ok(skill.content.includes(`(${path})`), `Missing link to ${path}`);
    return readFileSync(join(skill.resourceBase.path, path), 'utf8');
  };
  const template = readResource('templates/consultation-report.md');
  for (const heading of ['核心结论', '争点、依据与适用', '证据与材料清单', '需要补充的信息', '下一步行动', '引用与检索说明']) {
    assert.match(template, new RegExp('^## .*' + heading, 'm'));
  }
  assert.match(template, /\[法1\][\s\S]+\[案1\]/);
  assert.match(readResource('references/amounts.md'), /law_court_fees[\s\S]+preservationAmountYuan/);
  assert.match(checkDefinition('law-family-consultation').content, /婚姻家庭编解释（一）、（二）/);
});

test('bundles one research entry with four workflows, a case template and a tool roadmap', () => {
  const skill = checkDefinition('law-research');
  assert.match(skill.content, /默认不启用商业数据库/);
  assert.match(skill.content, /不启动检索/);
  const links = [...skill.content.matchAll(/\]\(([^)]+)\)/g)].map(([, path]) => path);
  assert.deepEqual(links, [
    'workflows/legal-article-retrieval.md', 'workflows/case-retrieval.md',
    'workflows/similar-case-search-compare.md', 'workflows/legal-fact-checker.md',
    'references/data-sources.md',
  ]);
  const readResource = path => readFileSync(join(skill.resourceBase.path, path), 'utf8');
  const [articles, cases, comparison, factCheck, sources] = links.map(readResource);
  assert.match(articles, /`law_lookup`[\s\S]*`offline: true`/);
  assert.match(cases, /当前会话可见且用户已授权[\s\S]*本次没有可用的案例数据库接入[\s\S]*未找到可引用的案例/);
  for (const provider of ['华宇元典', '企查查法律数据', '北大法宝', '威科先行', '聚法']) assert.ok(sources.includes(provider));
  assert.match(sources, /本页是接入手册，不是运行配置/);
  assert.match(comparison, /templates\/case-report\.md/);
  assert.match(factCheck, /与原文不符.*未核验/);
  const report = readResource('templates/case-report.md');
  const roadmap = readResource('references/tooling.md');
  assert.deepEqual(report.match(/^## .+$/gm), [
    '## 一、检索说明', '## 二、争议焦点', '## 三、风险提示', '## 四、总结',
  ]);
  assert.match(roadmap, /`case_search`[\s\S]+`case_get`/);
});
