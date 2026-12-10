import { randomBytes } from 'node:crypto';
import { contentTypes, coverage, createSourceSheet, kinds, limits, maxCards, toolName } from './model.js';

export const name = 'law-sources';
export const inject = ['tools'];

const string = { type: 'string' };
const choice = (values, description) => ({ ...string, enum: values, description });
// DSH tool output schemas support a subset of JSON Schema. The source model
// enforces length bounds at runtime; describe the same bounds for the model.
const text = (maxLength, description) => ({ ...string, description: `${description} 最多 ${maxLength} 字符。` });
const item = {
  type: 'object', additionalProperties: false,
  required: ['kind', 'title', 'text', 'contentType', 'coverage'],
  properties: {
    kind: choice(kinds, '法规 law、案例 case、政策 policy、新闻 news、其他 other。'),
    title: text(limits.title, '资料标题；具体法规引用注明条号，案例注明案号（如已核）。'),
    publisher: text(limits.publisher, '发布机关、法院、媒体或其他出处；未知省略。'),
    date: text(limits.date, '原文标注的日期；法规注意注明公布或施行，未知省略。'),
    text: text(limits.text, '短文：一小段连续原文，或一至两句摘要。不要录入当事人隐私或案卷原文。'),
    contentType: choice(contentTypes, '逐字引用用 excerpt；改写、概括用 summary。'),
    coverage: choice(coverage, '已读原网页或官方原文用 original_read（不代表现行有效）；缓存/离线副本用 offline_copy；仅见检索摘要用 search_only。'),
    url: text(limits.url, '有可靠的 HTTP(S) 原文链接时必须提供；没有可用原文时省略，不能猜测。'),
  },
};

export function apply(ctx) {
  ctx.tools.register({
    name: toolName,
    description: '把本轮答复实际引用的公开来源登记为右侧参考资料，返回可直接嵌入正文的数字 Markdown 链接。这不是检索或核验工具。',
    parameters: {
      cited: { type: 'array', items: item, required: true,
        description: `按正文第一次引用顺序，至少一项、最多 ${maxCards} 项；同一来源复用编号。` },
      related: { type: 'array', items: item,
        description: `可选：有帮助但未引用的检索结果，不编号；和引用合计最多 ${maxCards} 项。` },
      language: choice(['zh', 'en'], '参考资料总入口的语言：中文 zh（默认）、英文 en。'),
    },
    timeoutMs: 5_000,
    output: {
      schema: {
        type: 'object', additionalProperties: false, required: ['status'],
        properties: {
          status: { ...string, enum: ['ok', 'error'] }, message: string, panelLink: string,
          links: { type: 'array', items: string }, sheet: { type: 'object', additionalProperties: false,
            required: ['id', 'sources'], properties: { id: string, sources: { type: 'object', additionalProperties: false,
              required: ['cited', 'related'], properties: {
                cited: { type: 'array', items: item }, related: { type: 'array', items: item },
              },
            } },
          },
        },
      },
      render: (_args, result) => [{ type: 'text', text: JSON.stringify(result.status === 'ok'
        ? { status: result.status, links: result.links, panelLink: result.panelLink } : result) }],
      presentationMeta: (_args, result) => result.status === 'ok' ? { lawSourceSheet: result.sheet } : {},
    },
    presentCall: () => ({ card: 'generic', title: '整理参考资料', kind: 'other' }),
    async execute(args, { signal }) {
      signal.throwIfAborted();
      return createSourceSheet(args, randomBytes(16).toString('hex'));
    },
  });
}
