import { createHash, randomUUID } from 'node:crypto';
import { basename, extname } from 'node:path';
import { extractDocx } from './docx.js';
import { inspectContract } from './review-rules.js';
import * as revisions from './revisions.js';
import { writeRevisionFile } from './review-export.js';

const readTool = 'contract_read';
const publishTool = 'contract_review_publish';
const exportCommand = 'contract-review-export';
const pageBudget = 7500; // Below the legal preset's 8192-character result pruner.
const maxFindings = 24;
const uuid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
const docIdPattern = /^[a-f0-9]{64}$/;
const levels = ['high', 'medium', 'low'];
const kinds = ['legal', 'commercial', 'missing', 'party', 'consistency'];
const string = { type: 'string' };
const integer = { type: 'integer' };
const choice = (values, description) => ({ ...string, enum: values, ...(description ? { description } : {}) });
const text = (maxLength, description) => ({ ...string, description: `${description} 最多 ${maxLength} 字符。` });
const within = (value, max, empty = false) => typeof value === 'string' && value.length <= max && (empty || !!value.trim());
const object = (properties, required = Object.keys(properties)) => ({ type: 'object', additionalProperties: false, properties, required });
const array = items => ({ type: 'array', items });
const status = choice(['ok', 'error']);
const blockSchema = object({ location: string, text: string });
const checkSchema = object({ location: string, quote: string, title: string, reason: string, level: choice(levels) });
const findingSchema = object({
  title: text(100, '具体的风险标题。'),
  reason: text(580, '说明风险如何触发、对当前立场的影响，以及需要确认的事实。'),
  level: choice(levels, 'high 高、medium 中、low 低。'),
  kind: choice(kinds, 'legal 法律、commercial 商业、missing 缺失、party 主体与授权、consistency 一致性。'),
  location: text(100, '工具返回的原始段落位置；缺失的条款可省略锚点。'),
  quote: text(1200, '与段落逐字匹配的连续原文；不得省略、归一化或跨段。'),
  replacement: text(1600, '对上述连续原文的完整替换文本；空串表示删除。只有能逐字替换的修改才填此字段。'),
  basis: text(480, '公开法源、条号、链接和核验状态，或说明这是商业/一致性判断。未核验勿写为现行有效。'),
}, ['title', 'reason', 'level', 'kind']);
const reportSchema = object({
  version: { ...integer, const: 1 }, reportId: string, ownerSessionId: string, filename: string, stance: string, scope: string,
  warnings: array(string), findings: array(object({
    ...findingSchema.properties, id: string, context: string, contextOffset: integer, editIssue: string, conflictIds: array(string),
    anchorAmbiguous: { type: 'boolean' },
  }, [...findingSchema.required, 'id'])),
});
const snapshotSchema = object({ path: string, documentId: string, sessionId: string });
const reviewError = error => ({ status: 'error', message: error instanceof Error ? error.message : '操作失败，请检查会话和文件权限。' });
const modelText = value => [{ type: 'text', text: JSON.stringify(value) }];
const hash = input => createHash('sha256').update(input).digest('hex');
const docId = (sessionId, file) => hash(JSON.stringify(['contract-read-v1', sessionId, file.path, hash(file.bytes)]));

async function sessionResult(ctx, agent, signal, visit) {
  const observation = await ctx.sessionQuery.observeSession(agent.session.id, { projectionMode: 'none', signal });
  try {
    if (observation.source !== 'live' || observation.header.id !== agent.session.id) throw new Error('当前会话不可用，请回到原审查会话后重试。');
    const { events, inheritedEventCount } = observation;
    const calls = new Map();
    const key = ({ turn, step }, callId) => JSON.stringify([turn, step, callId]);
    for (let i = inheritedEventCount; i < events.length; i++) {
      const event = events[i];
      if (event.type === 'tool/call' && [readTool, publishTool].includes(event.data.name)) {
        calls.set(key(event.data, event.data.callId), event.data.name);
      }
    }
    for (let i = events.length - 1; i >= inheritedEventCount; i--) {
      const event = events[i];
      if (event.type !== 'tool/result' || !event.data.meta || event.data.message.isError) continue;
      const tool = calls.get(key(event.data, event.data.message.toolCallId));
      if (tool && visit(event.data.meta, tool, event.seq)) return event.seq;
    }
  } finally { observation[Symbol.dispose](); }
}

function pageOf(filename, documentId, doc, offset) {
  if (offset >= doc.blocks.length) throw new Error('游标超出正文范围。');
  const warnings = ['仅提取正文与表格段落。确定性检查是初筛，不是法律结论。', ...doc.warnings];
  const page = { status: 'ok', filename, documentId, total: doc.blocks.length, offset, blocks: [], checks: [], warnings };
  // Split even a very long escaped paragraph's model representation into distinct
  // informational views by refusing it, never truncate text needed by exact anchors.
  let cost = JSON.stringify(page).length + 160;
  for (const block of doc.blocks.slice(offset, offset + 30)) {
    const size = JSON.stringify(block).length + 1;
    if (cost + size > pageBudget) {
      if (!page.blocks.length) throw new Error('此段落的转义文本超过单页上限，请拆分该段后重新审查。');
      break;
    }
    page.blocks.push(block);
    cost += size;
  }
  const locations = new Set(page.blocks.map(block => block.location));
  let omittedChecks = 0;
  // Run on the document so cross-paragraph checks (e.g. dispute mechanisms) are possible.
  for (const check of inspectContract(doc.blocks)) {
    if (!locations.has(check.location)) continue;
    const size = JSON.stringify(check).length + 1;
    if (page.checks.length >= 20 || cost + size > pageBudget) { omittedChecks++; continue; }
    page.checks.push(check);
    cost += size;
  }
  const end = offset + page.blocks.length;
  if (end < page.total) page.nextOffset = end;
  if (omittedChecks) page.omittedChecks = omittedChecks;
  return page;
}

function matchFinding(finding, id, blocks, covered) {
  if (!within(finding.title, 100) || !within(finding.reason, 580) || !levels.includes(finding.level) || !kinds.includes(finding.kind)
    || (finding.basis !== undefined && !within(finding.basis, 480))) throw new Error(`风险 ${id} 的描述、分类或依据不符合字段要求。`);
  const { location, quote, replacement } = finding;
  if (location === undefined && quote === undefined && replacement === undefined) return { ...finding, id };
  if (!within(location, 100) || !within(quote, 1200)) throw new Error(`风险 ${id} 必须同时给出段落位置和逐字原文。`);
  if (replacement !== undefined && !within(replacement, 1600, true)) throw new Error(`风险 ${id} 的替换建议超过长度限制或不是文本。`);
  const index = blocks.findIndex(block => block.location === location);
  if (index < 0 || !covered.has(index)) throw new Error(`风险 ${id} 指向未读取的段落。`);
  const value = blocks[index].text;
  const hit = value.indexOf(quote);
  if (hit < 0) throw new Error(`风险 ${id} 的原文与证据不符。`);
  const ambiguous = value.indexOf(quote, hit + 1) !== -1;
  const start = Math.max(0, hit - 100);
  return {
    ...finding, id,
    ...(ambiguous ? { anchorAmbiguous: true } : { context: value.slice(start, hit + quote.length + 100), contextOffset: hit - start }),
    ...(replacement === undefined ? {} : ambiguous ? { editIssue: '同段原文重复：请选更长且唯一的原文。' }
      : replacement === quote ? { editIssue: '替换后没有改动。' } : {}),
  };
}

const canEdit = item => typeof item.replacement === 'string' && item.location && item.quote && !item.editIssue;
const editOf = item => ({ location: item.location, original: item.quote, replacement: item.replacement });

function markConflicts(edits, blocks) {
  const textByLocation = new Map(blocks.map(block => [block.location, block.text]));
  const ranges = edits.map(item => {
    const start = textByLocation.get(item.location).indexOf(item.quote);
    return { item, start, end: start + item.quote.length };
  });
  for (let i = 0; i < ranges.length; i++) for (let j = i + 1; j < ranges.length; j++) {
    const a = ranges[i], b = ranges[j];
    if (a.item.location !== b.item.location || a.start >= b.end || b.start >= a.end) continue;
    (a.item.conflictIds ??= []).push(b.item.id);
    (b.item.conflictIds ??= []).push(a.item.id);
  }
}

export function registerReview(ctx, loadFile) {
  ctx.tools.register({
    name: readTool,
    description: '读取单份 DOCX 可提取的正文及表格段落，按页返回严格定位与文字初筛。不判断法律风险。只有在用户允许会话处理合同文字时才调用；输出可能进入模型上下文和会话记录。',
    parameters: {
      path: { ...text(4096, '本地 DOCX 路径，绝对或相对于当前会话目录。'), required: true },
      offset: { ...integer, description: '默认 0；续读使用上一页的 nextOffset（最大 600）。' },
      documentId: { ...text(64, '续读时必填，使用第一页的 documentId。') },
    },
    timeoutMs: 30_000,
    output: {
      schema: object({ status, message: string, page: object({
        status, filename: string, documentId: string, total: integer, offset: integer, nextOffset: integer,
        blocks: array(blockSchema), checks: array(checkSchema), warnings: array(string), omittedChecks: integer,
      }, ['status', 'filename', 'documentId', 'total', 'offset', 'blocks', 'checks', 'warnings']), snapshot: snapshotSchema }, ['status']),
      render: (_args, value) => modelText(value.page ?? value),
      presentationMeta: (_args, value) => value.status === 'ok' ? { contractRead: {
        ...value.snapshot, from: value.page.offset, to: value.page.offset + value.page.blocks.length, omittedChecks: value.page.omittedChecks ?? 0,
      } } : {},
    },
    presentCall: () => ({ card: 'generic', title: '提取合同正文', kind: 'other' }),
    async execute({ path, offset = 0, documentId }, { agent, signal }) {
      try {
        if (!agent || !within(path, 4096) || extname(path).toLowerCase() !== '.docx') throw new Error('请在会话中指定单份 DOCX 文件。');
        if (!Number.isSafeInteger(offset) || offset < 0 || offset > 600) throw new Error('读取游标不合法。');
        if (offset > 0 && (!docIdPattern.test(documentId ?? '') || !await sessionResult(ctx, agent, signal, (meta, tool) =>
          tool === readTool && meta?.contractRead?.documentId === documentId && meta.contractRead.sessionId === agent.session.id && meta.contractRead.to === offset))) {
          throw new Error('续读须使用本会话上一页返回的 documentId 和 nextOffset。');
        }
        const cwd = await ctx.workingDirectory.ensure(agent, signal);
        const file = await loadFile(ctx, path, cwd, signal);
        const id = docId(agent.session.id, file);
        if (documentId !== undefined && documentId !== id) throw new Error('合同或文件位置已变化，请从第一页重新审查。');
        const page = pageOf(basename(path), id, extractDocx(file.bytes), offset);
        signal.throwIfAborted();
        return { status: 'ok', page, snapshot: { path: file.path, documentId: id, sessionId: agent.session.id } };
      } catch (error) { signal.throwIfAborted(); return reviewError(error); }
    },
  });

  ctx.tools.register({
    name: publishTool,
    description: '把基于 contract_read 的立场化审查整理为会话里的风险侧栏；验证原文锚点，不验证法律结论或自动应用任何修改。',
    parameters: {
      documentId: { ...text(64, 'contract_read 返回的 documentId。'), required: true },
      stance: { ...text(160, '审查方、谈判地位或明确标注的中立假设。'), required: true },
      scope: { ...text(500, '合同类型、阶段、准据法、审查范围及未取得的附件等。'), required: true },
      findings: { ...array(findingSchema), required: true, description: '最多 24 项；按重要性排序。缺失条款可不锚定，但不能回写。没有识别出风险可传空数组并在答复说明覆盖和限制。' },
    },
    timeoutMs: 30_000,
    output: {
      schema: object({ status, message: string, report: reportSchema, snapshot: snapshotSchema }, ['status']),
      render: (_args, value) => modelText(value.status === 'ok' ? {
        status: 'ok', reportId: value.report.reportId, warnings: value.report.warnings,
        findings: value.report.findings.map(({ id, title, level, editIssue }) => ({ id, title, level, ...(editIssue ? { editIssue } : {}) })),
      } : value),
      presentationMeta: (_args, value) => value.status === 'ok'
        ? { contractReview: value.report, contractReviewSnapshot: value.snapshot } : {},
    },
    presentCall: () => ({ card: 'generic', title: '生成合同审查报告', kind: 'other' }),
    async execute({ documentId, stance, scope, findings }, { agent, signal }) {
      try {
        if (!agent || !docIdPattern.test(documentId) || !within(stance, 160) || !within(scope, 500)) throw new Error('需要已读取的合同及明确的审查立场和范围。');
        if (!Array.isArray(findings) || findings.length > maxFindings) throw new Error(`风险须为数组，最多 ${maxFindings} 项。`);
        let snapshot;
        const covered = new Set();
        let checksOmitted = false;
        await sessionResult(ctx, agent, signal, (meta, tool) => {
          const seen = meta?.contractRead;
          if (tool !== readTool || seen?.documentId !== documentId || seen.sessionId !== agent.session.id) return false;
          snapshot ??= { path: seen.path, documentId, sessionId: seen.sessionId };
          checksOmitted ||= seen.omittedChecks > 0;
          for (let i = seen.from; i < seen.to; i++) covered.add(i);
          return false;
        });
        if (!snapshot) throw new Error('本会话没有对应的读取记录；请先读取该合同。');
        const cwd = await ctx.workingDirectory.ensure(agent, signal);
        const file = await loadFile(ctx, snapshot.path, cwd, signal);
        if (docId(agent.session.id, file) !== documentId) throw new Error('原件已变化，请重新读取和审查。');
        const doc = extractDocx(file.bytes);
        const items = findings.map((item, index) => matchFinding(item, `f${index + 1}`, doc.blocks, covered));
        const edits = items.filter(canEdit);
        if (edits.length) {
          try {
            revisions.checkTrackedRevisions(file.bytes, edits.map(editOf)).forEach((issue, i) => {
              if (issue) edits[i].editIssue = issue;
            });
          } catch (error) {
            for (const item of edits) item.editIssue = reviewError(error).message;
          }
        }
        markConflicts(edits.filter(canEdit), doc.blocks);
        const warnings = ['风险等级和建议仅供人工复核；原件不会被修改。', ...doc.warnings];
        if (covered.size < doc.blocks.length) warnings.push(`本会话仅读取 ${covered.size}/${doc.blocks.length} 个可提取段落；报告不代表全篇审查。`);
        if (checksOmitted) warnings.push('部分确定性线索超过单页显示上限，请人工核对。');
        signal.throwIfAborted();
        return { status: 'ok', snapshot, report: {
          version: 1, reportId: randomUUID(), ownerSessionId: agent.session.id, filename: basename(file.path), stance, scope, warnings, findings: items,
        } };
      } catch (error) { signal.throwIfAborted(); return reviewError(error); }
    },
  });

  ctx.commands.register({
    name: exportCommand,
    description: '仅由用户确认：把指定风险的修订建议导出为会话目录中的独立 DOCX。',
    input: { hint: '<报告 ID> <f1,f2,…>' },
    async handler({ agent, rawInput, signal }) {
      const fail = text => ({ kind: 'error', text });
      try {
        const [id, list, extra] = rawInput.trim().split(/\s+/);
        if (extra || !uuid.test(id ?? '') || !/^f[1-9]\d?(?:,f[1-9]\d?){0,23}$/.test(list ?? '')) {
          return fail('请选择修订建议，或输入：/contract-review-export <报告 ID> <f1,f2,…>');
        }
        const ids = list.split(',');
        if (new Set(ids).size !== ids.length) return fail('同一风险只能采纳一次。');
        let report, snapshot;
        const sourceEventSeq = await sessionResult(ctx, agent, signal, (meta, tool) => {
          if (tool !== publishTool || meta?.contractReview?.reportId !== id || meta.contractReviewSnapshot?.sessionId !== agent.session.id) return false;
          report = meta.contractReview;
          snapshot = meta.contractReviewSnapshot;
          return true;
        });
        if (!report || report.version !== 1) return fail('本会话没有该报告；请在生成报告的原会话中导出。');
        const items = ids.map(id => report.findings.find(item => item.id === id));
        if (items.some(item => !item || !canEdit(item))) return fail('选择包含不存在或不可回写的建议，未导出。');
        const selected = new Set(ids);
        for (const item of items) {
          const conflict = item.conflictIds?.find(id => selected.has(id));
          if (conflict) return fail(`${item.id} 与 ${conflict} 在「${item.location}」的修订范围重叠，请撤销其中一项。`);
        }
        const cwd = await ctx.workingDirectory.ensure(agent, signal);
        const file = await loadFile(ctx, snapshot.path, cwd, signal);
        if (docId(agent.session.id, file) !== snapshot.documentId) return fail('原件已变化，未导出；请重新读取和审查。');
        const draft = revisions.applyTrackedRevisions(file.bytes, items.map(editOf));
        const filename = await writeRevisionFile(ctx, agent, cwd, draft, signal);
        return { kind: 'success', text: filename, sourceEventSeq };
      } catch (error) { signal.throwIfAborted(); return fail(reviewError(error).message); }
    },
  });
}
