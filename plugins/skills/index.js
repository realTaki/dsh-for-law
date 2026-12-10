import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

export const name = 'law-skills';
export const inject = ['skills'];

const bundledSkills = [
  'law-data-sources',
  'law-consultation',
  'law-family-consultation',
  'law-similar-case-analysis',
  'law-contract-version-review',
  'law-contract-review',
  'law-template-review',
  'law-supplemental-agreement-review',
  'law-policy-review',
  'law-legal-opinion',
  'cn-document-drafting',
  'law-research',
];

export function apply(ctx) {
  for (const name of bundledSkills) {
    const directory = new URL(`../../skills/${name}/`, import.meta.url);
    const instructions = new URL('SKILL.md', directory);
    const [, declaredName, description, content] = readFileSync(instructions, 'utf8')
      .match(/^---\r?\nname: ([a-z0-9-]+)\r?\ndescription: ([^\r\n]+)\r?\n---\r?\n([\s\S]+)$/) ?? [];
    if (declaredName !== name || !description?.trim() || !content?.trim()) {
      throw new Error(`Invalid ${name} SKILL.md`);
    }
    ctx.skills.register({
      name,
      description: description.trim(),
      content: content.trim(),
      source: 'bundled',
      path: fileURLToPath(instructions),
      resourceBase: { kind: 'directory', path: fileURLToPath(directory) },
    });
  }
}
