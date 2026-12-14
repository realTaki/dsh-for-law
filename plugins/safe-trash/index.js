import { trashTool, wrappedBashTool } from '@dsh-for-law/legal-suite/plugins/rm2trash';
import { browserOperations } from '../browser/operations.js';

export const name = 'law-safe-trash';
export const inject = ['tools'];
export const toolName = 'law_trash_file';

const approvedHostTools = new Set(['working_directory', 'load_workspace_dependencies']);
const approvedScopedTools = new Set([
  'read', 'read_image', 'write', 'edit', 'glob', 'grep', 'skill', 'ask_user_question', 'present',
  'web_search', 'web_fetch', 'todo_write', 'document_render', 'document_convert', 'document_recalculate',
  'law_lookup', 'law_cite_sources', 'law_court_fees', 'contract_diff', 'contract_read',
  'contract_review_publish', 'policy_review_read', 'policy_review_report',
  ...browserOperations.map(operation => `mcp__playwright__${operation}`),
]);
const denial = '法律工作台未授权此工具。请按工具说明使用 law_trash_file 或受限 bash 的单条字面 rm；不允许其他 shell 命令、脚本、补丁删除或未经审核的工具。';

export function guardFor(tools, registered = new Map()) {
  return ({ name, agent, definition }) => {
    // Check what the pipeline actually selected, not a new lookup by agent/name.
    if (!agent || !definition || definition.name !== name) return denial;
    if (registered.has(name)) return definition === registered.get(name) ? undefined : denial;
    // Only compare with the unscoped root to distinguish Host tools from preset tools.
    if (approvedHostTools.has(name)) return definition === tools.get(name) ? undefined : denial;
    if (!approvedScopedTools.has(name) || definition === tools.get(name)) return denial;
  };
}

export function apply(ctx) {
  const definitions = [trashTool(ctx, toolName), wrappedBashTool(ctx)];
  ctx.tools.guard(guardFor(ctx.tools, new Map(definitions.map(tool => [tool.name, tool]))));
  for (const tool of definitions) ctx.tools.register(tool);
}
