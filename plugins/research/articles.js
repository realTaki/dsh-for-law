const digits = '零一二三四五六七八九';
const variants = '〇○壹贰貳两兩叁參肆伍陆陸柒捌玖拾佰仟萬';
const replacements = '零零一二二二二三三四五六六七八九十百千万';
const numeral = '[0-9０-９零〇○一二三四五六七八九十百千万萬两兩壹贰貳叁參肆伍陆陸柒捌玖拾佰仟廿卅卌]+';
const heading = new RegExp(`^第(${numeral})[条條](?:[\\t \\u00a0\\u3000]*之(${numeral}))?`, 'u');
const prefix = /^[\t \u00a0\u3000]*(?:(?:[-*+]|#{1,6})[\t \u00a0\u3000]+)?/u;
const horizontal = /^[\t \u00a0\u3000]+/u;
const section = new RegExp(`^第${numeral}(?:分编|分編|编|編|章|节|節|部分)|^(?:附\\s*[则則]|附件|附录|附錄|附[:：])`, 'u');
const tocTitle = /^目\s*[录錄]\s*[:：]?$/u;
const tocLeader = /(?:\.{2,}|[…⋯·]{2,}|…|\s{2,}|\t)\s*[0-9０-９]+\s*$/u;
const startsReference = new RegExp(`^(?:(?:[至到和及与與、，,]\\s*)?第${numeral}[条條款项目項目]|之(?:规定|規定)|的(?:规定|規定)|(?:规定|規定)(?:的|是|中)|以及|有关问题|有關問題)`, 'u');
const weakReference = /^(?:规定|規定|所列|所称|所稱|增加|修改|删去|刪去)/u;
const hasSentence = /[。；！？]/u;

function parseGroup(text) {
  let sum = 0;
  let pending = 0;
  let lastUnit = 10000;
  for (const char of text) {
    const digit = digits.indexOf(char);
    if (digit >= 0) {
      if (pending || (!digit && !sum)) return undefined;
      pending = digit;
      continue;
    }
    const unit = { 十: 10, 百: 100, 千: 1000 }[char];
    if (!unit || unit >= lastUnit || (!pending && (sum || unit !== 10))) return undefined;
    sum += (pending || 1) * unit;
    pending = 0;
    lastUnit = unit;
  }
  return sum + pending;
}

function parseNumber(raw) {
  let number;
  const text = raw.normalize('NFKC').replace(/[〇○壹贰貳两兩叁參肆伍陆陸柒捌玖拾佰仟萬]/gu,
    (char) => replacements[variants.indexOf(char)])
    .replace(/^廿/u, '二十').replace(/^卅/u, '三十').replace(/^卌/u, '四十');
  if (/^\d+$/u.test(text)) number = Number(text);
  else if (/^[零一二三四五六七八九]+$/u.test(text)) number = Number([...text].map((char) => digits.indexOf(char)).join(''));
  else {
    const parts = text.split('万');
    if (parts.length === 1) number = parseGroup(text);
    else if (parts.length === 2 && parts[0]) {
      const groups = [parseGroup(parts[0]), parseGroup(parts[1].replace(/^零/u, ''))];
      if (groups.every((value) => value !== undefined) && groups[0] > 0) number = groups[0] * 10000 + groups[1];
    }
  }
  return Number.isSafeInteger(number) && number > 0 ? number : undefined;
}

function linesOf(text) {
  return Array.from(text.matchAll(/[^\r\n]+/gu), ({ 0: line, index }) => {
    const depth = line.match(prefix)[0].length;
    return { content: line.slice(depth).trimEnd(), start: index + depth, boundary: index };
  }).filter(({ content }) => content);
}

/** Literal spans bounded by line-level headings, not mentions in the body. */
export function articleSpans(text) {
  const lines = linesOf(text);
  const entries = [];
  let inContents = false;
  for (let i = 0; i < lines.length; i++) {
    const { content, start, boundary } = lines[i];
    if (tocTitle.test(content)) {
      inContents = true;
      entries.push({ boundary });
      continue;
    }
    if (section.test(content)) {
      entries.push({ boundary });
      continue;
    }
    const match = content.match(heading);
    if (!match || tocLeader.test(content)) continue;
    const article = parseNumber(match[1]);
    if (!article || (match[2] && !parseNumber(match[2]))) continue;
    const tail = content.slice(match[0].length);
    const separator = tail.match(horizontal)?.[0] ?? tail.match(/^[:：、]/u)?.[0];
    const body = separator ? tail.slice(separator.length).trimStart() : tail;
    if (startsReference.test(body)) continue;
    if (!body) {
      // A standalone heading is useful only when followed by plausible body text.
      const next = lines[i + 1]?.content ?? '';
      if (heading.test(next) || section.test(next) || tocTitle.test(next) || !hasSentence.test(next)) continue;
    } else if (!separator && (!hasSentence.test(body) || weakReference.test(body))) continue;
    if (inContents && body && !hasSentence.test(body)) continue;
    inContents = false;
    entries.push({ start, boundary, article, insertion: Boolean(match[2]), weak: Boolean(body && !separator) });
  }

  const strong = new Set(entries.filter((entry) => entry.article && !entry.weak && !entry.insertion).map(({ article }) => article));
  const plausible = entries.filter((entry, i) => {
    if (!entry.weak) return true;
    // Without a visible delimiter the line could be a reference. Require an
    // adjacent consecutive heading, and prefer a separated heading of that number.
    if (!entry.insertion && strong.has(entry.article)) return false;
    return entries[i - 1]?.article === entry.article - 1 || entries[i + 1]?.article === entry.article + 1;
  });
  const spans = new Map();
  for (let i = 0; i < plausible.length; i++) {
    const { start, article, insertion } = plausible[i];
    if (!article || insertion) continue;
    const end = start + text.slice(start, plausible[i + 1]?.boundary ?? text.length).trimEnd().length;
    // Do not claim an exact match if two substantive headings have the same number.
    spans.set(article, spans.has(article) ? undefined : { start, end });
  }
  return spans;
}
