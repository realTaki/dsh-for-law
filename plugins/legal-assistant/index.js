import { readFileSync } from 'node:fs';

export const name = 'law-templates';
export const inject = ['systemPrompt'];

const templates = [
  ['deployment:persona-prefix', 'IDENTITY'],
  ['dsh-for-law:behavior', 'SOUL'],
  ['dsh-for-law:workspace', 'AGENTS'],
  ['dsh-for-law:tools', 'TOOLS'],
  ['dsh-for-law:user-profile', 'USER'],
];

// This module is mounted only inside the legal preset's scope. Cordis owns
// the section disposers, so the contribution follows the preset revision.
export function apply(ctx) {
  const base = ctx.systemPrompt.getSectionOrder('DEPLOYMENT_PERSONA_PREFIX');
  const sections = templates.map(([section, file], index) => {
    const text = readFileSync(new URL(`./templates/${file}.md`, import.meta.url), 'utf8').trim();
    if (!text) throw new Error(`Empty legal assistant template: ${file}`);
    return { name: section, order: base + index / 10, text, interpolate: false };
  });
  for (const section of sections) {
    ctx.effect(() => ctx.systemPrompt.section(section), `law-templates:${section.name}`);
  }
}
