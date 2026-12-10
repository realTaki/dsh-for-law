import { isAbsolute, join } from 'node:path';
import { searchOfficial } from './npc.js';
import { fetchOfficialText } from './npc-text.js';
import { createLocalCorpus } from './local.js';
import { createLookup, maxArticles } from './lookup.js';

export const name = 'law-research';
export const inject = ['tools'];

const string = { type: 'string' };
const integer = { type: 'integer' };
const documentKeys = ['id', 'title', 'source'];
const documentProperties = {
  id: string, title: string,
  source: { ...string, enum: ['official_live', 'official_cache', 'bundled_text'] },
  officialUrl: string, sourcePath: string, category: string, publisher: string,
  publishedAt: string, effectiveAt: string, validity: string, versionStatus: string, fetchedAt: string,
};

export function apply(ctx) {
  const profileDir = ctx.get('profileContext')?.dir;
  const directory = profileDir && isAbsolute(profileDir) ? join(profileDir, 'cache', 'dsh-for-law', 'official-laws-v1') : undefined;
  const lookup = createLookup({ local: createLocalCorpus({ directory }), search: searchOfficial, fetchText: fetchOfficialText });
  ctx.tools.register({
    name: 'law_lookup',
    description: '先按公开法规标题获取官方正文并同步本地缓存，失败再搜离线法规文本。可纯离线或按文档 ID 续读。不检索裁判案例。',
    parameters: {
      keyword: { ...string, description: '法规标题或公开简短关键词；不要填写案情、个人信息或客户材料。按条号查询时须用完整标题（可省略开头的“中华人民共和国”）；指定 documentId 时不用填写。' },
      focus: { ...string, description: '可选：普通摘录在正文中定位的短语或条号，仅本地匹配，不联网发送。' },
      articles: { type: 'array', items: { ...integer, minimum: 1 }, minItems: 1, maxItems: maxArticles,
        description: `可选：按整数条号精确取文，1–${maxArticles} 个正整数；仅在所选版本内匹配，不联网发送条号。不支持“某条之一”等插入条；missingArticles 表示未能确认，不代表该条不存在。每条摘录最多 3200 个字符，截断时给出 nextOffset 和 articleEndOffset。不可与 offset 同用。`,
      },
      offline: { type: 'boolean', description: '为 true 时完全跳过网络。' },
      limit: { ...integer, description: '普通摘录的离线候选条数，1–4，默认 3。' },
      documentId: { ...string, description: '按检索结果的文档 ID 续读或查条号，不联网。' },
      offset: { ...integer, description: '普通续读位置；使用上一结果的 nextOffset。条文截断时，articleEndOffset 是该条结束位置。' },
    },
    timeoutMs: 30000,
    isConcurrencySafe: () => true,
    output: {
      schema: {
        type: 'object', additionalProperties: false,
        required: ['status', 'online', 'results'],
        properties: {
          status: { ...string, enum: ['ok', 'no_results', 'unavailable', 'invalid_query', 'aborted'] },
          online: { ...string, enum: ['ok', 'skipped', 'no_results', 'unavailable', 'text_unavailable'] },
          cacheUpdated: { type: 'boolean' },
          requestedArticles: { type: 'array', items: integer },
          missingArticles: { type: 'array', items: integer },
          checkedDocument: { type: 'object', additionalProperties: false, required: documentKeys, properties: documentProperties },
          results: {
            type: 'array', items: {
              type: 'object', additionalProperties: false,
              required: [...documentKeys, 'excerpt', 'offset', 'textLength'],
              properties: {
                ...documentProperties,
                excerpt: string, offset: integer, textLength: integer, nextOffset: integer,
                article: integer, articleEndOffset: integer,
              },
            },
          },
        },
      },
      render: (_args, result) => [{ type: 'text', text: JSON.stringify(result, null, 2) }],
    },
    async execute(args, exec) {
      return lookup(args, exec.signal);
    },
  });
}
