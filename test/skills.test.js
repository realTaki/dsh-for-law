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

test('routes private documents and firm records to bundled guides without assuming integrations', () => {
  const skill = checkDefinition('law-data-sources');
  const readGuide = path => {
    assert.ok(skill.content.includes(`(${path})`), `Missing link to ${path}`);
    return readFileSync(join(skill.resourceBase.path, path), 'utf8');
  };
  const documents = readGuide('references/document-sources.md');
  assert.match(documents, /没有内置云资料库或知识库接口/);
  assert.match(documents, /语义检索只用于发现片段，关键结论回读对应原文/);
  assert.ok(documents.includes('(firm-records.md)'));
  const firm = readGuide('references/firm-records.md');
  assert.match(firm, /当前套件未内置这些管理功能/);
  assert.match(firm, /先回查是否已有记录或状态是否已变，不盲目重试/);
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
  const transcript = readResource('references/transcript-notes.md');
  assert.match(transcript, /用户提供的可读转写稿[\s\S]+本流程不转写/);
  assert.match(transcript, /时间戳是录音内位置，不能当作所述事件发生时间/);
  assert.match(checkDefinition('law-family-consultation').content, /婚姻家庭编解释（一）、（二）/);
});

test('shares review intake and deliverable guidance without assuming native Word output', () => {
  const review = checkDefinition('law-contract-review');
  const path = 'references/review-routing.md';
  assert.ok(review.content.includes(`(${path})`));
  const guidance = readFileSync(join(review.resourceBase.path, path), 'utf8');
  for (const name of ['law-template-review', 'law-supplemental-agreement-review']) {
    const skill = checkDefinition(name);
    assert.ok(skill.content.includes(`(../law-contract-review/${path})`));
    assert.match(guidance, new RegExp(name));
  }
  assert.match(guidance, /制度正文必需，参考文件可选/);
  assert.match(guidance, /文本替代，不是 Word 原生修订留痕或批注/);
  const opinion = checkDefinition('law-legal-opinion');
  assert.ok(opinion.content.includes('(templates/opinion-structure.md)'));
  assert.match(readFileSync(join(opinion.resourceBase.path, 'templates/opinion-structure.md'), 'utf8'), /明确、附条件或无法形成意见/);
});

test('bundles research workflows, a case template and a tool roadmap', () => {
  const skill = checkDefinition('law-research');
  assert.match(skill.content, /默认不启用商业数据库/);
  assert.match(skill.content, /不启动检索/);
  const links = new Set([...skill.content.matchAll(/\]\(([^)]+)\)/g)].map(([, path]) => path));
  const readResource = path => readFileSync(join(skill.resourceBase.path, path), 'utf8');
  const readLinked = path => {
    assert.ok(links.has(path), `Missing link to ${path}`);
    return readResource(path);
  };
  const [articles, cases, comparison, factCheck, sources] = [
    'workflows/legal-article-retrieval.md', 'workflows/case-retrieval.md',
    'workflows/similar-case-search-compare.md', 'workflows/legal-fact-checker.md',
    'references/data-sources.md',
  ].map(readLinked);
  assert.match(readLinked('workflows/company-research.md'), /先唯一确认主体/);
  assert.match(readLinked('workflows/cross-jurisdiction-research.md'), /不能假定覆盖/);
  assert.match(readLinked('workflows/administrative-penalty.md'), /不能替代处罚决定/);
  assert.match(readLinked('workflows/practice-materials.md'), /不把文章意见写成法院规则/);
  assert.match(comparison, /L1 单案速查[\s\S]+L2 标准类案[\s\S]+L3 深度研究/);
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
