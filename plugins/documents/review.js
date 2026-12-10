import { createHash } from 'node:crypto';
import { basename, extname } from 'node:path';
import { extractDocx, MAX_DOCX_BYTES } from '../contracts/docx.js';

export const MAX_FINDINGS = 24;
export const MAX_MISSING = 12;
export const MAX_REPORT_CHARS = 20_000;
export const CATEGORIES = ['text_risk', 'procedure_evidence', 'operational_improvement'];
export const PRIORITIES = ['high', 'medium', 'low'];
export const BASIS_STATUSES = ['public_text_read', 'offline_copy', 'pending', 'not_applicable'];
const snapshotPattern = /^[a-f0-9]{64}$/;
const maxPageChars = 7_000;
const maxPageBlocks = 20;

export class PolicyReviewError extends Error {
  constructor(code, message) {
    super(message);
    this.code = code;
  }
}

export const invalid = message => new PolicyReviewError('invalid_input', message);

export function checkRequest(path, snapshot, requiredSnapshot = false) {
  if (typeof path !== 'string' || path.length > 4096 || path.includes('\0') || extname(path).toLowerCase() !== '.docx') {
    throw invalid('请指定一份 .docx 文件；本工具不处理 PDF、扫描件或旧 .doc。');
  }
  if ((requiredSnapshot || snapshot !== undefined) && (typeof snapshot !== 'string' || !snapshotPattern.test(snapshot))) {
    throw invalid('请使用首次读取返回的 snapshot；文件更换后须重新开始。');
  }
}

export async function readPolicyDocx(ctx, { path, snapshot }, { agent, signal }) {
  signal.throwIfAborted();
  if (!agent) throw invalid('只能在会话中读取指定文件。');
  const cwd = await ctx.workingDirectory.ensure(agent, signal);
  const target = await ctx.fs.resolve(path, { cwd, signal });
  const before = await ctx.fs.stat(target, signal);
  if (before?.type !== 'file') throw new PolicyReviewError('file_unavailable', '找不到该 DOCX 普通文件，或没有读取权限。');
  if (before.size > MAX_DOCX_BYTES) throw new PolicyReviewError('unsupported_document', 'DOCX 超过 8 MiB。');
  const bytes = await ctx.fs.readBytes(target, signal, MAX_DOCX_BYTES);
  const after = await ctx.fs.stat(target, signal);
  signal.throwIfAborted();
  if (after?.type !== 'file' || before.version !== after.version) {
    throw new PolicyReviewError('document_changed', '文件读取期间发生变化，请从第一页重新审查。');
  }
  const hash = createHash('sha256').update(bytes).digest('hex');
  if (snapshot && hash !== snapshot) {
    throw new PolicyReviewError('document_changed', '文件已不是首次读取的版本；旧定位不能沿用，请从第一页重新审查。');
  }
  let parsed;
  try { parsed = extractDocx(bytes); }
  catch (error) { throw new PolicyReviewError('unsupported_document', error instanceof Error ? error.message : '无法解析 DOCX。'); }
  return {
    file: basename(path), snapshot: hash, warnings: parsed.warnings,
    blocks: parsed.blocks.map((block, index) => ({ id: index + 1, ...block })),
  };
}

export function buildReadPage(document, offset) {
  if (offset >= document.blocks.length) throw invalid('游标超出范围，请使用上一页的 nextOffset。');
  const page = {
    status: 'ok', file: document.file, snapshot: document.snapshot, totalBlocks: document.blocks.length,
    offset, blocks: [], warnings: document.warnings,
  };
  let chars = JSON.stringify({ ...page, nextOffset: document.blocks.length }).length;
  for (const block of document.blocks.slice(offset, offset + maxPageBlocks)) {
    const size = JSON.stringify(block).length + 1;
    if (chars + size > maxPageChars) {
      if (page.blocks.length) break;
      throw new PolicyReviewError('unsupported_document', `第 ${block.id} 段的分页结果超过显示上限，无法完整返回；请拆分该段并另存副本，或标记未审查范围。`);
    }
    chars += size;
    page.blocks.push(block);
  }
  const nextOffset = offset + page.blocks.length;
  return nextOffset < document.blocks.length ? { ...page, nextOffset } : page;
}

function isText(value, max) {
  return typeof value === 'string' && value.length <= max && !!value.trim();
}

export function checkReport({ reviewedThrough, scopeNote, findings, missingMaterials }) {
  if (!Number.isSafeInteger(reviewedThrough) || reviewedThrough < 1 || !isText(scopeNote, 400)) {
    throw invalid('请提供已连续审查的最后段落 ID 和审查范围说明。');
  }
  if (!Array.isArray(findings) || findings.length > MAX_FINDINGS || !Array.isArray(missingMaterials) || missingMaterials.length > MAX_MISSING ||
      missingMaterials.some(value => !isText(value, 300))) {
    throw invalid(`请提供问题数组（最多 ${MAX_FINDINGS} 项）和待补材料数组（最多 ${MAX_MISSING} 项）；没有可传空数组。`);
  }
  for (const [index, item] of findings.entries()) {
    if (!item || !CATEGORIES.includes(item.category) || !PRIORITIES.includes(item.priority) ||
        !isText(item.reason, 500) || !isText(item.suggestion, 600) || !BASIS_STATUSES.includes(item.basisStatus) ||
        (item.basisStatus === 'not_applicable' ? item.basis !== undefined : !isText(item.basis, 400)) ||
        !Array.isArray(item.anchors) || !item.anchors.length || item.anchors.length > 3 ||
        item.anchors.some(anchor => !anchor || !Number.isSafeInteger(anchor.blockId) || anchor.blockId < 1 || !isText(anchor.quote, 500))) {
      throw invalid(`第 ${index + 1} 项缺少有效类别、优先级、理由、建议、依据状态或原文定位。`);
    }
  }
  const size = scopeNote.length + missingMaterials.reduce((sum, value) => sum + value.length, 0) + findings.reduce((sum, item) =>
    sum + item.reason.length + item.suggestion.length + (item.basis?.length ?? 0) + item.anchors.reduce((n, a) => n + a.quote.length, 0), 0);
  if (size > MAX_REPORT_CHARS) throw invalid(`报告文字超过 ${MAX_REPORT_CHARS} 字符，请缩短节选和说明，不要默默删除已识别的问题。`);
}

export function buildReport(document, { reviewedThrough, scopeNote, findings, missingMaterials }) {
  if (reviewedThrough > document.blocks.length) throw invalid('已审查段落 ID 超出文档范围。');
  const issues = [];
  const verified = findings.map((finding, index) => {
    const anchors = finding.anchors.map(({ blockId, quote }, quoteIndex) => {
      const block = document.blocks[blockId - 1];
      if (!block || blockId > reviewedThrough || !block.text.includes(quote)) {
        issues.push({ finding: index + 1, anchor: quoteIndex + 1, blockId,
          reason: !block ? '段落 ID 不存在。' : blockId > reviewedThrough ? '段落不在申报审查范围内。' : '引句不是该段连续的原文，请逐字核对。' });
        return null;
      }
      return { blockId, location: block.location, quote };
    });
    const { category, priority, reason, suggestion, basisStatus, basis } = finding;
    return { category, priority, anchors, reason, suggestion, basisStatus, ...(basis !== undefined ? { basis } : {}) };
  });
  if (issues.length) return { status: 'error', code: 'anchor_mismatch', message: '原文定位校验未通过，未生成报告。', issues };
  return {
    status: 'ok', file: document.file, snapshot: document.snapshot,
    coverage: reviewedThrough < document.blocks.length || document.warnings.length ? 'limited' : 'extracted_text_only',
    totalBlocks: document.blocks.length, reviewedThrough, scopeNote,
    warnings: document.warnings, findings: verified, missingMaterials,
    note: '仅核对制度原文引句及位置；审查范围、法源状态和法律判断由助手提供，未经本工具验证。未列问题不等于无风险或已合规。',
  };
}
