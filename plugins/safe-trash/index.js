import { trashTool, wrappedBashTool } from '@dsh-for-law/legal-suite/plugins/rm2trash';
import { browserOperations } from '../browser/operations.js';

export const name = 'law-safe-trash';
export const inject = ['tools'];
export const toolName = 'law_trash_file';

const approvedHostTools = new Set(['working_directory', 'load_workspace_dependencies', 'present']);
const approvedScopedTools = new Set([
  'read', 'read_image', 'write', 'edit', 'glob', 'grep', 'skill', 'ask_user_question',
  'web_search', 'web_fetch', 'todo_write', 'office_render', 'office_convert', 'office_recalculate',
  'law_lookup', 'law_cite_sources', 'law_court_fees', 'contract_diff', 'contract_read',
  'contract_review_publish', 'policy_review_read', 'policy_review_report',
  ...browserOperations.map(operation => `mcp__playwright__${operation}`),
]);
const denial = '法律工作台未授权此工具。请按工具说明使用 law_trash_file 或受限 bash 的单条字面 rm；不允许其他 shell 命令、脚本、补丁删除或未经审核的工具。';

export function guardFor(tools, registered = new Map()) {
  return exec => {
    if (approvedHostTools.has(exec.name)) return;
    if (!exec.agent) return denial;
    const selected = tools.get(exec.name, exec.agent, exec.toolSet);
    if (registered.has(exec.name)) return selected === registered.get(exec.name) ? undefined : denial;
    // Never accept stock or same-name third-party bash/trash, even if scoped.
    if (!approvedScopedTools.has(exec.name) || !selected || selected === tools.get(exec.name)) return denial;
  };
}

export function apply(ctx) {
  const definitions = [trashTool(ctx, toolName), wrappedBashTool(ctx)];
  ctx.tools.guard(guardFor(ctx.tools, new Map(definitions.map(tool => [tool.name, tool]))));
  for (const tool of definitions) ctx.tools.register(tool);
}
