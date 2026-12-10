import {
  BASIS_STATUSES, buildReadPage, buildReport, CATEGORIES, checkReport, checkRequest, invalid,
  MAX_FINDINGS, MAX_MISSING, PolicyReviewError, PRIORITIES, readPolicyDocx,
} from './review.js';

export const name = 'law-documents';
export const inject = ['tools', 'fs', 'workingDirectory'];

const string = { type: 'string' };
const integer = { type: 'integer' };
const choice = values => ({ ...string, enum: values });
const array = items => ({ type: 'array', items });
const object = (properties, required) => ({ type: 'object', additionalProperties: false, properties, required });
const path = { ...string, description: '用户指定的 DOCX 在 Host 上的路径，绝对路径或相对会话工作目录。' };
const snapshot = { ...string, description: '首次读取返回的 snapshot。' };
const anchor = { blockId: integer, quote: { ...string, description: '该段连续逐字引句，不插入省略号；最多 500 字符。' } };
const finding = {
  category: { ...choice(CATEGORIES), description: '条款风险 text_risk、程序证据 procedure_evidence 或执行优化 operational_improvement。' },
  priority: { ...choice(PRIORITIES), description: '处理优先级。' },
  reason: { ...string, description: '问题、理由及触发情形；假设和待核事实不能写成事实。最多 500 字符。' },
  suggestion: { ...string, description: '可替换文字、整改建议或补证行动。最多 600 字符。' },
  basisStatus: { ...choice(BASIS_STATUSES), description: '回读公开原文 public_text_read、离线副本 offline_copy、待核 pending、无外部依据适用 not_applicable；回读不等于核验效力。' },
  basis: { ...string, description: '除 not_applicable 外必填：来源、条号、适用版本或待核问题；有可核链接时附链接。最多 400 字符。' },
};
const findingKeys = ['category', 'priority', 'anchors', 'reason', 'suggestion', 'basisStatus'];
const metadata = { file: string, snapshot: string, totalBlocks: integer, warnings: array(string) };
const failure = object({
  status: choice(['error']), code: choice(['invalid_input', 'file_unavailable', 'document_changed', 'unsupported_document', 'anchor_mismatch']), message: string,
  issues: array(object({ finding: integer, anchor: integer, blockId: integer, reason: string }, ['finding', 'anchor', 'blockId', 'reason'])),
}, ['status', 'code', 'message']);

function output(properties, required, project = value => value) {
  return {
    schema: { oneOf: [object({ status: choice(['ok']), ...metadata, ...properties }, ['status', ...Object.keys(metadata), ...required]), failure] },
    render: (_args, value) => [{ type: 'text', text: JSON.stringify(project(value)) }],
  };
}

function reportSummary(value) {
  if (value.status !== 'ok') {
    if (!value.issues || value.issues.length <= 30) return value;
    return { ...value, issues: value.issues.slice(0, 30), omittedIssueCount: value.issues.length - 30 };
  }
  const { findings, scopeNote, missingMaterials, reviewedThrough, ...summary } = value;
  return {
    ...summary, declaredReviewedThrough: reviewedThrough, missingMaterialCount: missingMaterials.length,
    // The full draft is already in the tool call; avoid echoing it into the bounded result.
    verifiedLocations: findings.map(({ anchors }) => anchors.map(({ blockId, location }) => ({ blockId, location }))),
  };
}

function run(ctx, fn) {
  return async (args, exec) => {
    try {
      return await fn(ctx, args, exec);
    } catch (error) {
      exec.signal.throwIfAborted();
      if (error instanceof PolicyReviewError) return { status: 'error', code: error.code, message: error.message };
      if (error?.code === 'FS_TOO_LARGE') return { status: 'error', code: 'unsupported_document', message: 'DOCX 超过 8 MiB。' };
      if (typeof error?.code === 'string' && error.code.startsWith('FS_')) {
        return { status: 'error', code: 'file_unavailable', message: `无法通过会话文件系统读取文件（${error.code}）；请核对路径和读取权限。` };
      }
      throw error;
    }
  };
}

export function apply(ctx) {
  ctx.tools.register({
    name: 'policy_review_read',
    description: '分页提取一份 DOCX 规章制度的正文和表格段落，返回定位及漏读提示。仅在用户同意当前会话处理指定文件后调用：结果进入会话并可能发送给当前模型。',
    parameters: object({
      path,
      offset: { ...integer, description: '首页省略或传 0；续读使用上一页的 nextOffset。' },
      snapshot: { ...snapshot, description: '续读必须传首次读取的 snapshot；首次省略。' },
    }, ['path']),
    timeoutMs: 30_000,
    output: output({
      offset: integer, nextOffset: integer,
      blocks: array(object({ id: integer, location: string, text: string }, ['id', 'location', 'text'])),
    }, ['offset', 'blocks']),
    presentCall: () => ({ card: 'generic', title: '读取待审制度', kind: 'other' }),
    execute: run(ctx, async (ctx, { path, offset = 0, snapshot }, exec) => {
      if (!Number.isSafeInteger(offset) || offset < 0) throw invalid('无效的续读游标。');
      checkRequest(path, snapshot, offset !== 0);
      return buildReadPage(await readPolicyDocx(ctx, { path, snapshot }, exec), offset);
    }),
  });

  ctx.tools.register({
    name: 'policy_review_report',
    description: '重读同一份 DOCX，校验逐字引句及位置并返回摘要。仅在用户同意当前会话处理该文件后调用。不验证法源、实际审阅范围或合规，不写入文件。',
    parameters: object({
      path,
      snapshot,
      reviewedThrough: { ...integer, description: '确已从第 1 段连续审查到的最后段落 ID；不是页码。' },
      scopeNote: { ...string, description: '适用对象、地区、版本及审查范围；不明项照实标记。最多 400 字符。' },
      findings: { ...array(object({ ...finding, anchors: { ...array(object(anchor, ['blockId', 'quote'])), description: '每项给 1–3 处定位。' } }, findingKeys)),
        description: `按处理优先级提交有条款定位的问题，最多 ${MAX_FINDINGS} 项。` },
      missingMaterials: { ...array(string),
        description: `待补程序材料、实际执行证据、附件等；不把未见材料写成未履行。最多 ${MAX_MISSING} 项，每项最多 300 字符；没有可填空数组。` },
    }, ['path', 'snapshot', 'reviewedThrough', 'scopeNote', 'findings', 'missingMaterials']),
    timeoutMs: 30_000,
    output: output({
      coverage: choice(['limited', 'extracted_text_only']), reviewedThrough: integer, scopeNote: string, note: string,
      findings: array(object({ ...finding, anchors: array(object({ ...anchor, location: string }, ['blockId', 'quote', 'location'])) }, findingKeys)),
      missingMaterials: array(string),
    }, ['coverage', 'reviewedThrough', 'scopeNote', 'findings', 'missingMaterials', 'note'], reportSummary),
    presentCall: () => ({ card: 'generic', title: '校验制度审查报告', kind: 'other' }),
    execute: run(ctx, async (ctx, args, exec) => {
      checkRequest(args.path, args.snapshot, true);
      checkReport(args);
      return buildReport(await readPolicyDocx(ctx, args, exec), args);
    }),
  });
}
