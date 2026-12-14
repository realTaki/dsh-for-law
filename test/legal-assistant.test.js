import assert from 'node:assert/strict';
import test from 'node:test';
import { apply } from '../plugins/legal-assistant/index.js';

test('registers five ordered literal prompt sections and owns their disposal', () => {
  const sections = new Map();
  const effects = [];
  apply({
    systemPrompt: {
      getSectionOrder(key) {
        assert.equal(key, 'DEPLOYMENT_PERSONA_PREFIX');
        return 10;
      },
      section(value) {
        assert(!sections.has(value.name));
        sections.set(value.name, value);
        return () => sections.delete(value.name);
      },
    },
    effect(register) { effects.push(register()); },
  });
  assert.deepEqual([...sections.keys()], [
    'deployment:persona-prefix', 'dsh-for-law:behavior', 'dsh-for-law:workspace',
    'dsh-for-law:tools', 'dsh-for-law:user-profile',
  ]);
  const identity = sections.get('deployment:persona-prefix').text;
  assert.match(identity, /初步咨询意见/);
  assert.match(identity, /为律师、法务/);
  const workspace = sections.get('dsh-for-law:workspace').text;
  for (const name of ['law-consultation', 'law-contract', 'law-drafting', 'law-compliance', 'law-research', 'law-workbench-tasks']) {
    assert.ok(workspace.includes('`' + name + '`'), name);
  }
  const tools = sections.get('dsh-for-law:tools').text;
  const promptSkills = new Set([...`${workspace}\n${tools}`.matchAll(/`\/?((?:law-|cn-)[a-z-]+)`/g)].map(([, name]) => name));
  for (const name of [
    'law-family-consultation', 'law-contract-review', 'law-contract-version-review', 'law-template-review',
    'law-supplemental-agreement-review', 'law-policy-review', 'law-legal-opinion', 'cn-document-drafting',
    'law-similar-case-analysis', 'law-data-sources',
  ]) {
    assert.ok(!promptSkills.has(name), `Prompt still directs the agent to retired skill ${name}`);
  }
  assert.match(workspace, /自然语言/);
  assert.match(workspace, /接案材料、多文档表格审阅、业务或客户版摘要、去 AI 味润色/);
  assert.match(workspace, /具体文书[^。\n]*文书目录/);
  assert.match(identity, /法律判断和授权决定留给用户/);
  const behavior = sections.get('dsh-for-law:behavior').text;
  assert.match(behavior, /对话沟通，右侧看成果/);
  assert.match(behavior, /用户明确要求贴全文或不生成文件时照办/);
  const removal = tools.split('\n').find(line => line.startsWith('- **移除文件**'));
  assert.match(removal, /`law_trash_file`[^。]*默认移入系统回收站/);
  assert.match(removal, /只有用户明确要求永久删除这些指定文件时，才用 `rm --permanent -- '[^']+'`，不得加其他选项/);
  assert.match(removal, /普通的「删除」并非永久删除授权/);
  assert.match(removal, /工作区内的普通文件[^。]*不另弹确认/);
  assert.match(removal, /不删目录、不清空回收站/);
  assert.match(behavior, /只有用户明确要求永久删除这些指定文件时/);
  assert.match(workspace, /按「工具说明」处理，默认进系统回收站/);
  assert.match(tools, /用 `present` 交付[^]*本轮结束后显示/);
  assert.match(tools, /中途要先请用户查看再作答时，给获准的真实文件链接/);
  assert.match(behavior, /用当前会话可用且获准的工具自行完成/);
  assert.match(behavior, /不要让用户打开终端、复制粘贴命令、运行脚本或安装依赖/);
  assert.match(behavior, /工具不可用、权限不足或材料缺失时，继续完成不受影响的部分/);
  assert.match(sections.get('dsh-for-law:tools').text, /ask_user_question[\s\S]+web_search[\s\S]+web_fetch/);
  for (const [index, section] of [...sections.values()].entries()) {
    assert.equal(section.order, 10 + index / 10);
    assert.equal(section.interpolate, false);
    assert.match(section.text, /^# 法律工作台｜/);
  }
  effects.reverse().forEach(dispose => dispose());
  assert.equal(sections.size, 0);
});
