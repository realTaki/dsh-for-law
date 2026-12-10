import { basename, extname } from 'node:path';
import { extractDocx, MAX_DOCX_BYTES } from './docx.js';
import { compareBlocks } from './diff.js';
import { registerReview } from './review.js';

export const name = 'law-contracts';
export const inject = ['tools', 'fs', 'workingDirectory', 'sessionQuery', 'commands'];

const string = { type: 'string' };
const integer = { type: 'integer' };
const side = {
  type: 'object', additionalProperties: false, required: ['location', 'text'],
  properties: { location: string, text: string },
};

export async function readDocxFile(ctx, path, cwd, signal) {
  const target = await ctx.fs.resolve(path, { cwd, signal });
  const stat = await ctx.fs.stat(target, signal);
  if (stat?.type !== 'file') throw new Error('找不到普通文件。');
  if (stat.size > MAX_DOCX_BYTES) throw new Error('DOCX 超过 8 MiB。');
  const bytes = await ctx.fs.readBytes(target, signal, MAX_DOCX_BYTES);
  const current = await ctx.fs.stat(target, signal);
  if (current?.type !== 'file' || stat.version !== current.version) throw new Error('文件读取期间发生变化，请重试。');
  signal.throwIfAborted();
  return { bytes, path: ctx.fs.processPath(target) };
}

function buildPage(changes, offset) {
  let chars = 0;
  const page = [];
  for (const change of changes.slice(offset, offset + 40)) {
    const cost = JSON.stringify(change).length;
    if (page.length && chars + cost > 14_000) break;
    page.push(change);
    chars += cost;
  }
  return page;
}

export function apply(ctx) {
  registerReview(ctx, readDocxFile);
  ctx.tools.register({
    name: 'contract_diff',
    description: '本地对比同一合同的两份 DOCX 正文段落及表格段落。仅返回可定位的文本差异，不评估法律风险。不能核验版式、修订历史或嵌入附件。只在用户允许会话处理这些差异文本时调用。',
    parameters: {
      original: { ...string, required: true, description: '原版 A 的 DOCX 文件路径（相对于当前会话工作目录或绝对路径）。' },
      revised: { ...string, required: true, description: '修订版 B 的 DOCX 文件路径。' },
      offset: { ...integer, description: '可选：同一文件对的下一页游标，使用上次结果的 nextOffset；默认 0。' },
    },
    timeoutMs: 30_000,
    output: {
      schema: {
        type: 'object', additionalProperties: false, required: ['status'],
        properties: {
          status: { ...string, enum: ['ok', 'error'] }, message: string,
          original: string, revised: string, total: integer, offset: integer, nextOffset: integer,
          warnings: { type: 'array', items: string },
          changes: { type: 'array', items: {
            type: 'object', additionalProperties: false, required: ['id', 'type'],
            properties: { id: string, type: { ...string, enum: ['added', 'deleted', 'modified', 'moved', 'renumbered'] }, before: side, after: side },
          } },
        },
      },
      render: (_args, value) => [{ type: 'text', text: JSON.stringify(value) }],
      presentationMeta: (_args, value) => value.status === 'ok' ? { contractDiff: value } : { contractDiffError: value.message },
    },
    presentCall: () => ({ card: 'generic', title: '合同版本对比', kind: 'other' }),
    async execute(args, { agent, signal }) {
      const failure = message => ({ status: 'error', message });
      const { original, revised, offset = 0 } = args;
      if ([original, revised].some(path => typeof path !== 'string' || extname(path).toLowerCase() !== '.docx')) {
        return failure('请分别指定原版 A 和修订版 B 的 DOCX 路径。');
      }
      if (!Number.isSafeInteger(offset) || offset < 0) return failure('无效的续读游标。');
      if (!agent) return failure('只能在会话中读取文件。');
      const cwd = await ctx.workingDirectory.ensure(agent, signal);
      const documents = [];
      for (const [label, path] of [['原版 A', original], ['修订版 B', revised]]) {
        try { documents.push(extractDocx((await readDocxFile(ctx, path, cwd, signal)).bytes)); }
        catch (error) {
          signal.throwIfAborted();
          const reason = error instanceof Error ? error.message : '未知错误，请检查文件和读取权限。';
          return failure(`${label}读取失败：${reason}`);
        }
      }
      const [a, b] = documents;
      const warnings = [...new Set([
        '仅比较可提取的正文与表格段落，不覆盖版式或未提取内容。新增和删除表示未找到可靠配对，不排除改写或拆分合并。',
        ...a.warnings, ...b.warnings,
      ])];
      const changes = compareBlocks(a.blocks, b.blocks);
      signal.throwIfAborted();
      if (offset && offset >= changes.length) return failure('游标已超出差异范围；请从第一页重新比对。');
      const page = buildPage(changes, offset);
      const next = offset + page.length;
      return {
        status: 'ok', original: basename(original), revised: basename(revised), warnings,
        total: changes.length, offset, changes: page,
        ...(next < changes.length ? { nextOffset: next } : {}),
      };
    },
  });
}
