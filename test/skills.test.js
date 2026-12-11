import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { apply } from '../plugins/skills/index.js';

const skillsRoot = fileURLToPath(new URL('../skills', import.meta.url));
const registeredNames = [
  'law-consultation', 'law-contract', 'law-drafting', 'law-compliance', 'law-research', 'law-cross-border', 'law-workbench-tasks',
];
const definitions = [];
apply({ skills: { register: skill => definitions.push(skill) } });

function entry(name) {
  const skill = definitions.find(skill => skill.name === name);
  assert.ok(skill, `${name} is not registered`);
  return { path: skill.path, text: skill.content };
}

function markdown(path) {
  return { path, text: readFileSync(path, 'utf8') };
}

function* walk(directory) {
  for (const item of readdirSync(directory, { withFileTypes: true })) {
    const path = join(directory, item.name);
    if (item.isDirectory()) yield* walk(path);
    else if (item.isFile()) yield path;
  }
}

// Resolve destinations from the containing document, not the registry's shared resource base.
function localLinks({ path, text }) {
  const links = [];
  const prose = text.replace(/^ {0,3}(`{3,}|~{3,})[^\n]*\n[\s\S]*?^ {0,3}\1[ \t]*$/gm, '');
  const patterns = [
    /\]\([ \t]*(?:<([^>\n]+)>|([^\s)]+))/g,
    /^ {0,3}\[[^\]\n]+\]:[ \t]*(?:<([^>\n]+)>|([^\s]+))/gm,
  ];
  for (const pattern of patterns) {
    for (const match of prose.matchAll(pattern)) {
      const [, angle, bare] = match;
      const href = angle ?? bare;
      if (/^(?:[a-z][\w+.-]*:|\/\/|#)/i.test(href)) continue;
      const destination = decodeURIComponent(href.split(/[?#]/, 1)[0]);
      assert.ok(!isAbsolute(destination), `${path}: ${href} must be document-relative`);
      const target = resolve(dirname(path), destination);
      const within = relative(skillsRoot, target);
      assert.ok(within !== '..' && !within.startsWith(`..${sep}`) && !isAbsolute(within), `${path}: ${href} escapes skills/`);
      links.push({ target, line: prose.slice(prose.lastIndexOf('\n', match.index - 1) + 1).split('\n', 1)[0] });
    }
  }
  return links;
}

function readLinked(document, target, cue) {
  const path = join(skillsRoot, target);
  const links = localLinks(document).filter(link => link.target === path);
  assert.ok(links.length, `${relative(skillsRoot, document.path)} does not link to ${target}`);
  if (cue) assert.ok(links.some(link => cue.test(link.line)), `No discovery cue for ${target}`);
  return markdown(path);
}

test('registers all seven entry points in product order, with actual paths and shared resources', () => {
  assert.deepEqual(definitions.map(skill => skill.name), registeredNames);
  for (const skill of definitions) {
    assert.equal(skill.source, 'bundled');
    assert.equal(skill.resourceBase.kind, 'directory');
    assert.equal(resolve(skill.resourceBase.path), skillsRoot);
    assert.equal(skill.path, join(skillsRoot, skill.name, 'SKILL.md'));
    const source = markdown(skill.path).text;
    const frontmatter = source.match(/^---\r?\nname: ([\w-]+)\r?\ndescription: ([^\r\n]+)\r?\n---\r?\n([\s\S]+)$/);
    assert.ok(frontmatter, `Invalid frontmatter: ${skill.path}`);
    const [, name, description, body] = frontmatter;
    assert.equal(name, skill.name);
    assert.equal(description.trim(), skill.description);
    assert.ok(skill.content.endsWith(body.trim()), `${name}: raw body must remain unchanged after the locator`);
    const prefix = skill.content.slice(0, -body.trim().length);
    assert.ok(prefix.includes(`${name}/SKILL.md`), `${name}: locator must identify the loaded instruction file`);
  }
  const packagedEntries = [...walk(skillsRoot)].filter(path => path.endsWith(`${sep}SKILL.md`));
  assert.deepEqual(packagedEntries.sort(), definitions.map(skill => skill.path).sort());
});

test('catalog descriptions advertise Chinese task cues before the model loads a skill', () => {
  const cues = {
    'law-consultation': [/咨询/, /婚姻|家事|离婚/],
    'law-contract': [/合同/, /比对|对比|版本|改了/, /模板|模版/, /补充协议/],
    'law-drafting': [/起草|拟写/, /意见书/, /著作权登记|软著/, /起诉状|答辩状/],
    'law-compliance': [/制度|规章/, /员工手册|考勤|奖惩/],
    'law-research': [/法条|法规/, /类案/, /数据库|数据源/],
    'law-cross-border': [/涉外|跨境/, /国际.*仲裁|涉外诉讼/, /GDPR|数据出境/, /海外.*知产|商标|FTO/],
    'law-workbench-tasks': [/金额|费用|测算/, /纪要|转写/, /回核|核验|核对|事实核查/],
  };
  for (const { name, description } of definitions) {
    for (const cue of cues[name]) assert.match(description, cue, name);
  }
});

test('all local Markdown links in the bundled skill tree resolve from their own documents', () => {
  for (const path of walk(skillsRoot)) {
    if (!path.endsWith('.md')) continue;
    for (const { target } of localLinks(markdown(path))) {
      assert.ok(statSync(target, { throwIfNoEntry: false })?.isFile(), `${relative(skillsRoot, path)}: missing ${relative(skillsRoot, target)}`);
    }
  }
});

test('long results reuse existing delivery surfaces and short work stays in chat', () => {
  const draft = readLinked(entry('law-drafting'), 'law-drafting/workflow/COMMON.md');
  const policy = readLinked(entry('law-compliance'), 'law-compliance/branches/workplace-policy.md');
  const cases = readLinked(entry('law-research'), 'law-research/workflows/similar-case-search-compare.md');
  const version = readLinked(entry('law-contract'), 'law-contract/branches/version-diff.md');
  for (const document of [draft, policy, cases, version, entry('law-consultation'), entry('law-cross-border'), entry('law-workbench-tasks')]) {
    assert.match(document.text, /`present` 交付/, document.path);
  }
  assert.match(version.text, /右侧对比[^。]*不在聊天重贴差异表/);
  assert.match(policy.text, /不声称有专用制度审查按钮/);
  assert.match(entry('law-workbench-tasks').text, /金额测算直接在对话交付/);
});

test('consultation defers family rules and ships its structured report resources', () => {
  const consultation = entry('law-consultation');
  const family = readLinked(consultation, 'law-consultation/branches/family.md', /离婚|婚姻|家事/);
  assert.match(family.text, /婚姻家庭编解释/);
  assert.match(consultation.text, /离线[^。\n]*在线检索/);
  readLinked(consultation, 'tasks/calculation-and-deadlines/amounts.md');
  readLinked(consultation, 'tasks/intake-and-analysis/transcript-notes.md');
  const { text: template } = readLinked(consultation, 'law-consultation/templates/consultation-report.md');
  for (const heading of ['核心结论', '争点、依据与适用', '证据与材料清单', '需要补充的信息', '下一步行动', '引用与检索说明']) {
    assert.match(template, new RegExp('^## .*' + heading, 'm'));
  }
  assert.match(template, /\[法1\][\s\S]+\[案1\]/);
});

test('contract entry separates the four review goals and retains the guarded tool workflows', () => {
  const contract = entry('law-contract');
  const branch = (name, cue) => readLinked(contract, `law-contract/branches/${name}.md`, cue);
  const single = branch('single-contract', /单份|一份|实填/);
  assert.match(single.text, /授权|允许|同意/);
  assert.match(single.text, /会话/);
  assert.match(single.text, /`contract_read\b[\s\S]+`contract_review_publish\b/);
  for (const field of ['documentId', 'nextOffset', 'location', 'quote', 'replacement']) assert.ok(single.text.includes(field), field);
  assert.match(single.text, /人工|手动/);
  assert.match(single.text, /不代[^。\n]*(采纳|导出)/);
  readLinked(single, 'law-contract/references/procurement-checklist.md');

  const version = branch('version-diff', /两版|版本|比对|对比/);
  assert.match(version.text, /试用|尚待补齐|未完成/);
  assert.match(version.text, /授权|允许|同意/);
  assert.match(version.text, /`contract_diff`/);
  assert.match(version.text, /`original`[^\n]+`revised`/);
  assert.match(version.text, /`law_lookup`/);
  assert.match(version.text, /未读|未核/);

  const template = branch('template', /模板|模版/);
  assert.match(template.text, /基准/);
  const supplement = branch('supplement', /补充协议/);
  assert.match(supplement.text, /主合同/);
  for (const document of [single, template, supplement]) {
    const { text } = readLinked(document, 'law-contract/references/review-routing.md');
    assert.match(text, /不(?:是|等于)[^。\n]*Word 原生/);
  }
});

test('workplace policy branch keeps DOCX scope, consent, and quote verification safeguards', () => {
  const branch = readLinked(entry('law-compliance'), 'law-compliance/branches/workplace-policy.md', /员工手册|制度|规章/);
  assert.match(branch.text, /同意|授权/);
  assert.match(branch.text, /仅本地|不出机/);
  assert.match(branch.text, /`policy_review_read`[\s\S]+`policy_review_report`/);
  assert.match(branch.text, /`snapshot`/);
  assert.match(branch.text, /DOCX/);
  assert.match(branch.text, /未见材料[^。\n]*待核|缺[^。\n]*待核/);
  assert.match(branch.text, /不[^。\n]*宣称合规/);
  const checklist = readLinked(branch, 'law-compliance/references/workplace-policy.md');
  for (const cue of [/员工手册/, /考勤/, /奖惩/]) assert.match(checklist.text, cue);
});

test('drafting defers document selection and formal opinion to separate resources, and shares fact checks', () => {
  const drafting = entry('law-drafting');
  const catalog = readLinked(drafting, 'law-drafting/CATALOG.md');
  const [ordinary, elementBased] = catalog.text.split(/^## 要素式文书/m);
  assert.match(ordinary, /^\| 劳动仲裁申请书 \|/m);
  assert.match(elementBased, /^\| 侵害商业秘密纠纷起诉状 \|/m);
  const documents = readLinked(drafting, 'law-drafting/branches/document-drafting.md', /文书|起诉状|软著/);
  readLinked(documents, 'law-drafting/CATALOG.md');
  assert.match(documents.text, /要素式[^。\n]*没有匹配模板/);
  const opinion = readLinked(drafting, 'law-drafting/branches/legal-opinion.md', /意见书/);
  assert.match(readLinked(opinion, 'law-drafting/templates/opinion-structure.md').text, /附条件/);
  readLinked(drafting, 'tasks/verification/legal-fact-checker.md');
});

test('research defers workflows, source setup, and case-report resources', () => {
  const research = entry('law-research');
  const workflow = (name, cue) => readLinked(research, `law-research/workflows/${name}.md`, cue);
  assert.match(research.text, /不[^。\n]*启用商业数据库|商业[^。\n]*默认不/);
  assert.match(research.text, /不[^。\n]*启动检索/);
  readLinked(research, 'tasks/verification/legal-fact-checker.md');
  assert.match(workflow('legal-article-retrieval', /法规|法条|条文/).text, /`law_lookup`[\s\S]*`offline: true`/);
  assert.match(workflow('case-retrieval', /案例|案号/).text, /授权/);
  const comparison = workflow('similar-case-search-compare', /类案/);
  assert.match(comparison.text, /L1\b[\s\S]+L2\b[\s\S]+L3\b/);
  assert.match(comparison.text, /反例|反向/);
  assert.match(comparison.text, /回读|原文/);
  const report = readLinked(comparison, 'law-research/templates/case-report.md');
  assert.deepEqual(report.text.match(/^## .+$/gm), [
    '## 一、检索说明', '## 二、争议焦点', '## 三、风险提示', '## 四、总结',
  ]);
  assert.match(workflow('company-research').text, /唯一确认主体/);
  assert.match(workflow('cross-jurisdiction-research').text, /不能假定覆盖/);
  assert.match(workflow('administrative-penalty').text, /不能替代处罚决定/);
  assert.match(workflow('practice-materials').text, /不把文章意见写成法院规则/);
  const sources = readLinked(research, 'law-research/branches/data-sources.md', /接入|数据源|数据库/);
  assert.match(sources.text, /凭据|密钥/);
  const documents = readLinked(sources, 'law-research/references/document-sources.md');
  assert.match(documents.text, /没有内置[^。\n]*知识库/);
  assert.match(documents.text, /回读[^。\n]*原文/);
  const firm = readLinked(sources, 'law-research/references/firm-records.md');
  assert.match(firm.text, /未内置/);
  assert.match(firm.text, /不盲目重试/);
  readLinked(documents, 'law-research/references/firm-records.md');
  const providers = markdown(join(skillsRoot, 'law-research/references/data-sources.md')).text;
  for (const provider of ['华宇元典', '企查查法律数据', '北大法宝', '威科先行', '聚法']) assert.ok(providers.includes(provider));
  const roadmap = markdown(join(skillsRoot, 'law-research/references/tooling.md')).text;
  assert.match(roadmap, /`case_search`[\s\S]+`case_get`/);
});

test('workbench routes each supporting task to one shared resource without registering another skill', () => {
  const workbench = entry('law-workbench-tasks');
  const amounts = readLinked(workbench, 'tasks/calculation-and-deadlines/amounts.md', /金额|时限|费用|期限/);
  assert.match(amounts.text, /law_court_fees[\s\S]+preservationAmountYuan/);
  const transcript = readLinked(workbench, 'tasks/intake-and-analysis/transcript-notes.md', /转写|纪要/);
  assert.match(transcript.text, /不转写/);
  assert.match(transcript.text, /时间戳[^。\n]*录音[^。\n]*事件/);
  const intake = readLinked(workbench, 'tasks/intake-and-analysis/matter-intake.md', /接案/);
  assert.match(intake.text, /对话直接提醒紧急事项/);
  assert.doesNotMatch(intake.text, /\/legal-clinic:deadlines/);
  const table = readLinked(workbench, 'tasks/intake-and-analysis/tabular-review.md', /表格/);
  assert.match(table.text, /默认一个本地 `\.xlsx`/);
  assert.match(table.text, /不自动上传或同步/);
  const polish = readLinked(workbench, 'tasks/writing-and-output/de-ai-polish.md', /润色/);
  assert.match(polish.text, /仅修改候选稿/);
  const summary = readLinked(workbench, 'tasks/writing-and-output/stakeholder-summary.md', /业务|客户/);
  assert.match(summary.text, /不发送、不代审批/);
  const factCheck = readLinked(workbench, 'tasks/verification/legal-fact-checker.md', /核验|核对|核查/);
  assert.match(factCheck.text, /与原文不符.*未核验/);
  readLinked(factCheck, 'law-research/references/citation-scan.md');
});

test('cross-border entry isolates foreign-law workflows and links its five core branches', () => {
  const cb = entry('law-cross-border');
  const gate = readLinked(cb, 'law-cross-border/workflows/jurisdiction-gate.md', /前置门禁|法域/);
  readLinked(gate, 'law-research/workflows/cross-jurisdiction-research.md');
  readLinked(gate, 'tasks/verification/legal-fact-checker.md');
  for (const [file, cue] of [
    ['branches/cross-border-contract.md', /涉外合同|英文/],
    ['branches/dispute-arbitration.md', /国际.*仲裁|涉外/],
    ['branches/compliance-privacy.md', /GDPR|数据出境|合规/],
    ['branches/ip-overseas.md', /海外.*商标|FTO|知产/],
    ['branches/outbound-investment.md', /出海|尽调|投融资/],
  ]) {
    const branch = readLinked(cb, `law-cross-border/${file}`, cue);
    readLinked(branch, 'law-cross-border/workflows/jurisdiction-gate.md');
  }
  readLinked(cb, 'law-cross-border/references/README.md');
  readLinked(cb, 'law-cross-border/templates/README.md');
});
