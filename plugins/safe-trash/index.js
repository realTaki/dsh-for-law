import { randomUUID } from 'node:crypto';
import { inspectTarget } from './target.js';
import { prepareTrash, performTrash, supportsTrash } from './native.js';
import { browserOperations } from '../browser/operations.js';

export const name = 'law-safe-trash';
export const inject = ['tools'];
export const toolName = 'law_trash_file';

const approvedHostTools = new Set(['working_directory', 'load_workspace_dependencies', 'present']);
const approvedScopedTools = new Set([
  'read', 'read_image', 'write', 'edit', 'glob', 'grep', 'skill', 'ask_user_question',
  'web_search', 'web_fetch', 'todo_write', 'office_render', 'office_convert', 'office_recalculate',
  'law_lookup', 'law_cite_sources', 'law_court_fees', 'contract_diff', 'contract_read',
  'contract_review_publish', 'policy_review_read', 'policy_review_report', toolName,
  ...browserOperations.map(operation => `mcp__playwright__${operation}`),
]);
const denial = '法律工作台未授权此工具。移除文件只能使用 law_trash_file 并由用户逐项确认；禁止命令、脚本、补丁删除及通用 MCP 绕行。';

export function guardFor(tools) {
  return exec => {
    if (approvedHostTools.has(exec.name)) return;
    if (!approvedScopedTools.has(exec.name) || !exec.agent) return denial;
    // In particular, do not let a global MCP named "playwright" replace a
    // disconnected preset-local gated browser. Check the actual dispatch view.
    const selected = tools.get(exec.name, exec.agent, exec.toolSet);
    if (!selected || selected === tools.get(exec.name)) return denial;
  };
}

const approve = '移到系统回收站';
const reject = '保留文件';

async function confirm(questions, { agent, signal }, absolute) {
  const id = randomUUID();
  const deadline = AbortSignal.any([signal, AbortSignal.timeout(90000)]);
  const question = '是否把以下这一份文件移到系统回收站？';
  // Render the path as literal text even when it contains Markdown punctuation.
  const ticks = '`'.repeat(Math.max(3, ...Array.from(absolute.matchAll(/`+/g), m => m[0].length + 1)));
  const detail = `${ticks}\n${absolute}\n${ticks}`;
  let response;
  try {
    response = await questions.ask({ agent, signal: deadline, questions: [{
      id, question, detail, header: '确认移除文件',
      options: [{ label: reject }, { label: approve }],
      intent: { kind: 'approval', approve, reject },
    }] });
  } catch {
    throw new Error('未取得交互确认（可能已超时、取消或界面未连接）；没有移动文件。');
  }
  if (deadline.aborted || response?.answers?.length !== 1) return false;
  const [answer] = response.answers;
  return answer?.id === id && Array.isArray(answer.selected) && answer.selected.length === 1
    && answer.selected[0] === approve && answer.custom === undefined;
}

export function trashTool(ctx, { inspect = inspectTarget, prepare = prepareTrash, supported = supportsTrash } = {}) {
  const rootFor = agent => {
    const session = agent?.session;
    const root = session?.header?.cwd;
    const policy = session && ctx.get('sandboxPolicy')?.resolve({ session });
    if (!root || policy?.workspaceRoot !== root) throw new Error('当前会话没有可核验的原始工作目录；没有移动文件。');
    // The OS destination is outside the workspace. Do not escape a confined
    // session's policy or request a wider sandbox to make the move possible.
    if (policy.mode !== 'danger-full-access') {
      throw new Error('当前会话为只读或仅允许写入工作区，不能写入系统回收站；没有移动文件。');
    }
    return root;
  };

  return {
    name: toolName,
    description: '只在用户要求移除指定文件时使用。每次仅处理会话原始工作目录内的一份普通文件，弹出包含绝对路径的一次性确认，确认后移到当前系统的废纸篓/回收站。拒绝、超时或失败绝不改用永久删除。',
    parameters: { path: { type: 'string', required: true, description: '单一文件的字面路径（相对原始工作目录，或绝对路径）；不接受目录、链接、通配符或批量。' } },
    // Exclusive by default. Confirmation and native execution have separate deadlines.
    presentCall: () => ({ card: 'generic', title: '移到系统回收站', kind: 'other' }),
    output: {
      schema: { type: 'object', required: ['status', 'path'], additionalProperties: false,
        properties: { status: { type: 'string', enum: ['trashed', 'not_confirmed'] }, path: { type: 'string' } } },
      render: (_args, result) => [{ type: 'text', text: JSON.stringify(result) }],
    },
    async execute(args, exec) {
      const { agent, signal } = exec;
      signal.throwIfAborted();
      if (!supported()) throw new Error('此平台没有启用受支持的系统回收站；没有移动文件。');
      const root = rootFor(agent);
      const questions = ctx.get('userQuestions');
      if (!questions) throw new Error('当前界面无法请求用户确认；没有移动文件。');
      const first = await inspect(root, args.path);
      const recycle = await prepare(first.absolute);
      if (!await confirm(questions, exec, first.absolute)) return { status: 'not_confirmed', path: first.absolute };
      signal.throwIfAborted();
      const current = await inspect(rootFor(agent), first.absolute);
      if (first.absolute !== current.absolute || first.identity !== current.identity) {
        throw new Error('文件或其目录在确认期间已变更；没有移动文件。');
      }
      rootFor(agent);
      signal.throwIfAborted();
      await performTrash(recycle);
      return { status: 'trashed', path: first.absolute };
    },
  };
}

export function apply(ctx) {
  ctx.tools.guard(guardFor(ctx.tools));
  ctx.tools.register(trashTool(ctx));
}
