import { articleSpans } from './articles.js';
import { normalizeKeyword } from './local.js';

const excerptSize = 3200;
export const maxArticles = 10;
const maxKeyword = 100;
const clean = (value) => typeof value === 'string' ? value.trim() : '';

function describeSource(record) {
  const result = {
    id: record.id, title: record.title, source: record.source,
    officialUrl: record.url || record.officialUrl,
    sourcePath: record.sourcePath,
    category: record.lawType || record.category,
    publisher: record.publisher || record.issuer,
    publishedAt: record.publishedAt || record.publicationDate,
    effectiveAt: record.effectiveAt || record.effectiveDate,
    validity: record.validity || record.status,
    versionStatus: record.versionStatus,
    fetchedAt: record.fetchedAt,
  };
  return Object.fromEntries(Object.entries(result).filter(([, value]) => value !== undefined));
}

function describe(record, { focus = '', offset, position = 0, article, articleEnd } = {}) {
  const focused = focus ? record.text.indexOf(focus) : -1;
  const start = offset ?? Math.max(0, (focused >= 0 ? focused : position) - 240);
  const boundary = articleEnd ?? record.text.length;
  const excerpt = record.text.slice(start, Math.min(start + excerptSize, boundary));
  const end = start + excerpt.length;
  return {
    ...describeSource(record),
    excerpt, offset: start, textLength: record.text.length,
    ...(article === undefined ? {} : { article }),
    ...(end < boundary ? { nextOffset: end, ...(article === undefined ? {} : { articleEndOffset: boundary }) } : {}),
  };
}

function select(hits, keyword) {
  const key = normalizeKeyword(keyword);
  const related = hits.filter((hit) => normalizeKeyword(hit.title).includes(key));
  return related.find((hit) => normalizeKeyword(hit.title) === key && hit.validity === '有效') ??
    related.find((hit) => normalizeKeyword(hit.title) === key) ??
    related.find((hit) => hit.validity === '有效') ?? related[0];
}

function selectArticleRecord(records, keyword) {
  const key = normalizeKeyword(keyword);
  const shortTitle = (title) => title.replace(/^中华人民共和国/u, '');
  let best, bestScore = -Infinity;
  for (const record of records) {
    const title = normalizeKeyword(record.title);
    if (title !== key && shortTitle(title) !== shortTitle(key)) continue;
    const validity = record.validity || record.status;
    const historical = record.versionStatus === 'historical' || ['已修改', '已废止', '失效', '尚未生效'].includes(validity);
    const score = (historical ? 0 : validity === '有效' ? 8 : 4) + (title === key ? 2 : 0) +
      (record.source === 'official_cache' ? 1 : 0);
    if (score > bestScore) [best, bestScore] = [record, score];
  }
  return best;
}

function describeArticles(record, requestedArticles, online) {
  const spans = articleSpans(record.text);
  const results = [], missingArticles = [];
  for (const article of requestedArticles) {
    const span = spans.get(article);
    if (span) results.push(describe(record, { article, offset: span.start, articleEnd: span.end }));
    else missingArticles.push(article);
  }
  return {
    status: results.length ? 'ok' : 'no_results', online, requestedArticles, missingArticles, results,
    ...(results.length ? {} : { checkedDocument: describeSource(record) }),
  };
}

export function createLookup({ local, search, fetchText }) {
  return async function lookup(args, signal) {
    let requestedArticles;
    const empty = (status, online) => ({ status, online, results: [],
      ...(requestedArticles ? { requestedArticles, missingArticles: requestedArticles } : {}),
    });
    const deadline = AbortSignal.timeout(22000);
    const onlineSignal = signal ? AbortSignal.any([signal, deadline]) : deadline;
    const focus = clean(args.focus).slice(0, maxKeyword);
    try {
      signal?.throwIfAborted();
      if (args.articles !== undefined) {
        const { articles } = args;
        if (!Array.isArray(articles) || !articles.length || articles.length > maxArticles || args.offset !== undefined ||
            [...articles].some((number) => !Number.isSafeInteger(number) || number <= 0)) return empty('invalid_query', 'skipped');
        requestedArticles = [...new Set(articles)];
      }
      if (args.documentId !== undefined) {
        const id = clean(args.documentId);
        const offset = args.offset ?? 0;
        if (!/^[a-f0-9]{32}$/i.test(id) || !Number.isSafeInteger(offset) || offset < 0) return empty('invalid_query', 'skipped');
        const record = await local.get(id);
        signal?.throwIfAborted();
        if (!record || offset >= record.text.length) return empty('no_results', 'skipped');
        if (requestedArticles) return describeArticles(record, requestedArticles, 'skipped');
        return { status: 'ok', online: 'skipped', results: [describe(record, { offset })] };
      }

      const keyword = clean(args.keyword);
      if (!keyword || keyword.length > maxKeyword || !normalizeKeyword(keyword) || /[\r\n]/u.test(keyword)) {
        return empty('invalid_query', 'skipped');
      }
      let online = 'skipped';
      if (!args.offline) {
        try {
          const hits = await search(keyword.replace(/^[《〈]|[》〉]$/gu, ''), { limit: 10, signal: onlineSignal });
          online = hits.status === 'ok' || hits.status === 'no_results' ? 'no_results' : 'unavailable';
          const hit = hits.status === 'ok' && (requestedArticles ? selectArticleRecord(hits.results, keyword) : select(hits.results, keyword));
          if (hit && !onlineSignal.aborted) {
            const body = await fetchText(hit, { signal: onlineSignal });
            signal?.throwIfAborted();
            online = 'text_unavailable';
            if (typeof body?.text === 'string' && body.text.trim() && !onlineSignal.aborted) {
              const fetchedAt = new Date().toISOString();
              const cacheUpdated = await local.save(hit, body.text, fetchedAt);
              signal?.throwIfAborted();
              const record = { ...hit, text: body.text, fetchedAt, source: 'official_live' };
              // Never fill gaps in a selected live text from potentially different versions.
              if (requestedArticles) return { ...describeArticles(record, requestedArticles, 'ok'), cacheUpdated };
              return { status: 'ok', online: 'ok', cacheUpdated, results: [describe(record, { focus })] };
            }
          }
          if (onlineSignal.aborted) online = 'unavailable';
        } catch {
          online = 'unavailable';
        }
      }
      signal?.throwIfAborted();
      if (requestedArticles) {
        const seedTitles = await local.exactSeedTitles(keyword);
        signal?.throwIfAborted();
        // Use a known full title to put exact cache hits above body-only matches.
        const searchTitle = selectArticleRecord(seedTitles ?? [], keyword)?.title ?? keyword;
        const { matches, available } = await local.search(searchTitle, 4, signal);
        signal?.throwIfAborted();
        const record = selectArticleRecord([...matches.map(({ record }) => record), ...(seedTitles ?? [])], keyword);
        return record ? describeArticles(record, requestedArticles, online) : empty(available ? 'no_results' : 'unavailable', online);
      }
      const limit = Number.isFinite(args.limit) ? Math.max(1, Math.min(4, Math.trunc(args.limit))) : 3;
      const { matches, available } = await local.search(keyword, limit, signal);
      signal?.throwIfAborted();
      if (!matches.length) return empty(available ? 'no_results' : 'unavailable', online);
      return { status: 'ok', online, results: matches.map(({ record, position }) => describe(record, { focus, position })) };
    } catch {
      return empty(signal?.aborted ? 'aborted' : 'unavailable', 'skipped');
    }
  };
}
