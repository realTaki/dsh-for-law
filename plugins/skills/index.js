import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

export const name = 'law-skills';
export const inject = ['skills'];

const skillsRoot = new URL('../../skills/', import.meta.url);
const bundledSkills = [
  'law-consultation',
  'law-contract',
  'law-drafting',
  'law-compliance',
  'law-research',
  'law-cross-border',
  'law-workbench-tasks',
];

export function apply(ctx) {
  for (const name of bundledSkills) {
    const entry = `${name}/SKILL.md`;
    const instructions = new URL(entry, skillsRoot);
    const [, declaredName, description, content] = readFileSync(instructions, 'utf8')
      .match(/^---\r?\nname: ([a-z0-9-]+)\r?\ndescription: ([^\r\n]+)\r?\n---\r?\n([\s\S]+)$/) ?? [];
    if (declaredName !== name || !description?.trim() || !content?.trim()) {
      throw new Error(`Invalid ${name} SKILL.md`);
    }
    ctx.skills.register({
      name,
      description: description.trim(),
      // Keep links portable in Git and installed packages. The locator tells
      // the model where the entry file sits relative to the shared base.
      content: `入口文件：\`${entry}\`（相对于技能资源根目录）。用文件读取工具按实际路径读取链接；Markdown 相对链接以包含该链接的文件所在目录为准，不以会话工作目录为准。子文档不是独立技能。\n\n${content.trim()}`,
      source: 'bundled',
      path: fileURLToPath(instructions),
      resourceBase: { kind: 'directory', path: fileURLToPath(skillsRoot) },
    });
  }
}
