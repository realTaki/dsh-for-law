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
  assert.match(sections.get('deployment:persona-prefix').text, /法律研究与文书辅助助手/);
  assert.match(sections.get('dsh-for-law:tools').text, /ask_user_question[\s\S]+web_search[\s\S]+web_fetch/);
  for (const [index, section] of [...sections.values()].entries()) {
    assert.equal(section.order, 10 + index / 10);
    assert.equal(section.interpolate, false);
    assert.match(section.text, /^# 法律工作台｜/);
  }
  effects.reverse().forEach(dispose => dispose());
  assert.equal(sections.size, 0);
});
