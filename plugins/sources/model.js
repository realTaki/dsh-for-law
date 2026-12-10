import { z } from 'zod';

export const toolName = 'law_cite_sources';
export const projectionKey = 'lawSources';
export const maxCards = 24;
export const kinds = ['law', 'case', 'policy', 'news', 'other'];
export const coverage = ['original_read', 'offline_copy', 'search_only'];
export const contentTypes = ['excerpt', 'summary'];
const id = z.string().regex(/^[0-9a-f]{32}$/u);
const field = max => z.string().max(max).refine(value => value.trim().length > 0);
export const limits = { title: 200, publisher: 100, date: 40, text: 600, url: 2048 };

export function safeOriginalUrl(value) {
  if (typeof value !== 'string' || value.length > limits.url || !/^https?:\/\//iu.test(value)
    || /[\s\x00-\x1F\x7F\\]/u.test(value)) return undefined;
  try {
    const url = new URL(value);
    if (url.hostname && !url.username && !url.password) return url.href.length <= limits.url ? url.href : undefined;
  } catch { /* not an absolute web URL */ }
  return undefined;
}

const card = z.strictObject({
  kind: z.enum(kinds), title: field(limits.title), publisher: field(limits.publisher).optional(),
  date: field(limits.date).optional(), text: field(limits.text), contentType: z.enum(contentTypes),
  coverage: z.enum(coverage), url: z.string().refine(value => safeOriginalUrl(value) === value).optional(),
});
const citedCards = z.array(card).min(1).max(maxCards);
const otherCards = z.array(card).max(maxCards - 1);
const cardList = z.strictObject({ cited: citedCards, related: otherCards })
  .refine(value => value.cited.length + value.related.length <= maxCards);
const sheet = z.strictObject({ id, sources: cardList });

export function createSourceSheet(args, sheetId) {
  const { cited, related = [], language = 'zh' } = args;
  if (!Array.isArray(cited) || !Array.isArray(related) || !cited.length || cited.length + related.length > maxCards) {
    return { status: 'error', message: `至少提交 1 项引用，引用和其他检索结果合计不得超过 ${maxCards} 项。` };
  }
  const seen = new Set();
  function normalize(entry) {
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) throw new Error('资料格式无效。');
    const plain = key => typeof entry[key] === 'string' ? entry[key].trim() : entry[key];
    const result = {
      kind: entry.kind, title: plain('title'), text: plain('text'),
      contentType: entry.contentType, coverage: entry.coverage,
    };
    for (const key of ['publisher', 'date']) {
      if (entry[key] !== undefined) result[key] = plain(key);
    }
    if (entry.url !== undefined) {
      result.url = safeOriginalUrl(entry.url);
      if (!result.url) throw new Error('原文链接须为不带账号密码的 HTTP(S) 网址；无可靠链接时应省略。');
    }
    if (!card.safeParse(result).success) throw new Error('资料的标题、短文、来源类别或核验状态不符合要求。');
    // A law can have one document URL but several distinct article titles.
    const key = JSON.stringify([result.title, result.url ?? result.publisher ?? '']);
    if (seen.has(key)) throw new Error('同一资料只登记一次；正文重复引用时复用原编号。');
    seen.add(key);
    return result;
  }
  try {
    const value = sheet.parse({ id: sheetId, sources: { cited: cited.map(normalize), related: related.map(normalize) } });
    // Native chat Markdown sends an absolute file-shaped address to the tab
    // resolver. This reserved path is a virtual handle: never created or read.
    const base = `/dsh-law-sources-${value.id}.law-sources`;
    const links = value.sources.cited.map((_entry, i) => `[\\[${i + 1}\\]](${base}#L${i + 1})`);
    const label = language === 'en' ? `Sources (${links.length})` : `参考资料（${links.length}）`;
    return { status: 'ok', sheet: value, links, panelLink: `[${label}](${base})` };
  } catch (error) {
    return { status: 'error', message: error instanceof z.ZodError ? '参考资料格式无效。' : error.message };
  }
}

const sheets = z.record(id, cardList);
export const sourceProjection = {
  key: projectionKey,
  stateVersion: 1,
  stateSchema: sheets,
  init: () => ({}),
  apply(state, event) {
    if (event.type !== 'tool/result' || event.data.message?.isError) return state;
    // Only the registered tool emits this namespaced, schema-checked meta.
    // ToolResultMessage deliberately carries the call ID, not the tool name.
    const result = sheet.safeParse(event.data.meta?.lawSourceSheet);
    if (!result.success || Object.hasOwn(state, result.data.id)) return state;
    return { ...state, [result.data.id]: result.data.sources };
  },
  wire: { viewSchema: sheets, view: state => state, summary: false },
};
