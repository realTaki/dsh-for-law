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
  assert.match(workspace, /law-consultation[\s\S]+law-family-consultation[\s\S]+law-legal-opinion/);
  assert.match(identity, /法律判断和授权决定留给用户/);
  const behavior = sections.get('dsh-for-law:behavior').text;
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
