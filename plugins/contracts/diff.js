const MAX_BLOCKS = 600;
const MAX_BLOCK_LENGTH = 6_000;
const MAX_TEXT_LENGTH = 180_000;

function prepare(blocks, name) {
  if (!Array.isArray(blocks)) throw new TypeError(`${name} must be an array`);
  if (blocks.length > MAX_BLOCKS) throw new RangeError(`${name} exceeds ${MAX_BLOCKS} blocks`);
  let length = 0;
  return Array.from(blocks, (block, index) => {
    if (!block || !Object.hasOwn(block, 'location') || typeof block.text !== 'string') {
      throw new TypeError(`${name}[${index}] must have location and string text`);
    }
    const { location, text } = block;
    if (text.length > MAX_BLOCK_LENGTH) {
      throw new RangeError(`${name}[${index}] exceeds ${MAX_BLOCK_LENGTH} UTF-16 units`);
    }
    length += text.length;
    if (length > MAX_TEXT_LENGTH) throw new RangeError(`${name} exceeds ${MAX_TEXT_LENGTH} UTF-16 units`);
    const key = text.replace(/\r\n?/g, '\n');
    return { index, excerpt: { location, text }, key, label: clauseLabel(key) };
  });
}

function label(family, rawNumber, body) {
  if (/^[0-9０-９]/u.test(rawNumber)) {
    // A width/zero-padding change alone is not a change of clause number.
    const number = rawNumber.replace(/[０-９]/gu, digit => String(digit.charCodeAt(0) - 0xff10))
      .replace(/(^|\.)0+(?=[0-9])/g, '$1');
    return { family: `${family}:decimal`, number, body };
  }
  return { family: `${family}:Chinese`, number: rawNumber.replace(/〇/g, '零').replace(/两/g, '二'), body };
}

function clauseLabel(text) {
  // Deliberately avoid prefix stripping for unmarked decimals, dates, amounts,
  // and prose such as “Section 2 governs …”. The body must be identical.
  const chinese = /^第([0-9０-９]+|[零〇一二三四五六七八九十百千两]+)([条章节款])([:：][ \t\u3000]*|[ \t\u3000]+)([\s\S]+)$/u.exec(text);
  if (chinese) return label(`第${chinese[2]}${chinese[3].trim()}`, chinese[1], chinese[4]);
  const english = /^(Section|Clause|Article)[ \t]+([0-9]+(?:\.[0-9]+)*)([:：])[ \t]*([\s\S]+)$/u.exec(text);
  if (english) return label(english[1] + english[3], english[2], english[4]);
  const list = /^([0-9０-９]+(?:\.[0-9０-９]+)*|[零〇一二三四五六七八九十百千两]+)([.．、])[ \t\u3000]*([\s\S]+)$/u.exec(text);
  // A full stop needs separating whitespace to distinguish it from a decimal.
  if (list && (list[2] === '、' || /[ \t\u3000]/u.test(text[list[1].length + 1]))) {
    return label(list[2], list[1], list[3]);
  }
  return null;
}

function indexBy(blocks, keyOf) {
  const index = new Map();
  for (const block of blocks) {
    const key = keyOf(block);
    const entry = index.get(key);
    if (entry) entry.count++;
    else index.set(key, { block, count: 1 });
  }
  return index;
}

// All longest increasing subsequences are considered, not an arbitrary LCS
// tie-break. A pair is stationary only if every longest backbone includes it;
// it is displaced only if none can include it. Quadratic in exact unique pairs.
function classifyOrder(pairs) {
  const prefix = new Uint16Array(pairs.length).fill(1);
  const suffix = new Uint16Array(pairs.length).fill(1);
  let longest = 0;
  for (let i = 0; i < pairs.length; i++) {
    for (let j = 0; j < i; j++) {
      if (pairs[j].after.index < pairs[i].after.index) prefix[i] = Math.max(prefix[i], prefix[j] + 1);
    }
    longest = Math.max(longest, prefix[i]);
  }
  for (let i = pairs.length - 1; i >= 0; i--) {
    for (let j = i + 1; j < pairs.length; j++) {
      if (pairs[j].after.index > pairs[i].after.index) suffix[i] = Math.max(suffix[i], suffix[j] + 1);
    }
  }
  const ranks = new Uint16Array(longest + 1);
  const eligible = pairs.map((_, i) => prefix[i] + suffix[i] - 1 === longest);
  for (let i = 0; i < pairs.length; i++) if (eligible[i]) ranks[prefix[i]]++;
  return pairs.map((pair, i) => ({ ...pair, order: !eligible[i] ? 'displaced'
    : ranks[prefix[i]] === 1 ? 'stationary' : 'ambiguous' }));
}

function looksEdited(before, after) {
  // A single localized replacement with substantial exact context. No fuzzy
  // token normalization or distance matrix. Both full excerpts are returned.
  let prefix = 0;
  const limit = Math.min(before.length, after.length);
  while (prefix < limit && before[prefix] === after[prefix]) prefix++;
  let suffix = 0;
  while (suffix < limit - prefix && before[before.length - suffix - 1] === after[after.length - suffix - 1]) {
    suffix++;
  }
  const shared = before.slice(0, prefix) + before.slice(before.length - suffix);
  return (shared.length * 3 >= Math.max(before.length, after.length) * 2) &&
    (shared.match(/[\p{L}\p{N}]/gu)?.length ?? 0) >= 6 && /\p{L}/u.test(shared);
}

/**
 * Compare document-order arrays of { location, text }, returning only changes.
 * `location` is opaque metadata; both side excerpts retain the original text.
 * Only line endings are normalized for comparison; internal whitespace, case,
 * punctuation, Unicode forms and digits are not folded. IDs are stable for the
 * same inputs, with deletions first (before order), then other rows (after order).
 *
 * `moved` means an exact unique block displaced relative to the longest ordered
 * set of exact unique matches, not a claim about who moved it or when. Index or
 * page changes alone are not moves. `renumbered` requires an unambiguous,
 * distinctly marked changed label and exact body in a non-crossing alignment.
 * `modified` is limited to unique blocks with strong local textual evidence in
 * an otherwise unambiguous singleton gap. Unresolved cases (e.g. tied swaps,
 * repeated text or splits/merges) remain `deleted`/`added` unmatched blocks, not
 * proof of actual deletion/insertion. No styling, metadata or legal analysis.
 * Auto-numbering and omitted content are outside scope unless in extracted text.
 * Limits per side: 600 blocks, 6,000 UTF-16 units/block, 180,000 UTF-16 units total.
 * O(n² + text length) work for n blocks within these bounds, O(n + text length) space.
 */
export function compareBlocks(before, after) {
  const left = prepare(before, 'before');
  const right = prepare(after, 'after');
  const beforeExact = indexBy(left, block => block.key);
  const afterExact = indexBy(right, block => block.key);
  const bodyOf = block => block.label?.body ?? block.key;
  const beforeBody = indexBy(left, bodyOf);
  const afterBody = indexBy(right, bodyOf);
  const pairedBefore = new Set();
  const pairedAfter = new Map();
  const uncertainBefore = new Set();
  const uncertainAfter = new Set();
  const anchors = [];
  function match(a, b, type) {
    pairedBefore.add(a.index);
    pairedAfter.set(b.index, { type, before: a });
  }

  const exactPairs = [];
  for (const block of left) {
    const candidate = afterExact.get(block.key);
    if (beforeExact.get(block.key).count === 1 && candidate?.count === 1) {
      exactPairs.push({ before: block, after: candidate.block });
    }
  }
  for (const pair of classifyOrder(exactPairs)) {
    if (pair.order === 'stationary') {
      match(pair.before, pair.after);
      anchors.push(pair);
    } else {
      uncertainBefore.add(pair.before.index);
      uncertainAfter.add(pair.after.index);
      if (pair.order === 'displaced') match(pair.before, pair.after, 'moved');
    }
  }

  function compareGap(a, b) {
    if (a.length === b.length && a.every((block, i) => block.key === b[i].key)) {
      for (let i = 0; i < a.length; i++) match(a[i], b[i]);
      return;
    }

    const containsReorder = a.some(block => uncertainBefore.has(block.index)) ||
      b.some(block => uncertainAfter.has(block.index));
    if (containsReorder) return;

    // If all copies of shared text occur in this gap and their relative
    // sequence agrees, they can be left unchanged without choosing among copies
    // across anchors. A duplicate count change still remains unresolved.
    const sharedA = a.filter(block => afterExact.has(block.key));
    const sharedB = b.filter(block => beforeExact.has(block.key));
    const inGapA = indexBy(sharedA, block => block.key);
    const inGapB = indexBy(sharedB, block => block.key);
    if (sharedA.length === sharedB.length && sharedA.every((block, i) => block.key === sharedB[i].key &&
      inGapA.get(block.key).count === beforeExact.get(block.key).count &&
      inGapB.get(block.key).count === afterExact.get(block.key).count)) {
      for (let i = 0; i < sharedA.length; i++) match(sharedA[i], sharedB[i]);
    }

    const renumbers = [];
    const gapAfterIndices = new Set(b.map(block => block.index));
    for (const block of a) {
      const label = block.label;
      if (!label || pairedBefore.has(block.index) || afterExact.has(block.key)) continue;
      const entry = afterBody.get(label.body);
      if (beforeBody.get(label.body).count !== 1 || entry?.count !== 1) continue;
      const candidate = entry.block;
      if (candidate.label?.family === label.family && candidate.label.number !== label.number &&
        label.body.trim() && gapAfterIndices.has(candidate.index) && !pairedAfter.has(candidate.index) &&
        !beforeExact.has(candidate.key)) {
        renumbers.push({ before: block, after: candidate });
      }
    }
    // Do not use renumbering to mask simultaneous reordering. Also respect
    // retained duplicates, which might cross a candidate despite equal bodies.
    if (renumbers.every((pair, i) => !i || renumbers[i - 1].after.index < pair.after.index)) {
      for (const pair of renumbers) {
        if (sharedB.some(block => pairedAfter.has(block.index) &&
          (pairedAfter.get(block.index).before.index < pair.before.index) !== (block.index < pair.after.index))) {
          continue;
        }
        match(pair.before, pair.after, 'renumbered');
      }
    }

    // Refine a gap with unchanged and renumbered anchors; do not bridge one
    // of those anchors merely because two unpaired paragraphs share wording.
    let previousA = 0;
    let previousB = 0;
    const startA = a[0]?.index ?? 0;
    for (let endB = 0; endB <= b.length; endB++) {
      const anchor = endB === b.length ? null : pairedAfter.get(b[endB].index);
      if (endB < b.length && !anchor) continue;
      const endA = anchor ? anchor.before.index - startA : a.length;
      if (endA - previousA === 1 && endB - previousB === 1) {
        const block = a[previousA];
        const candidate = b[previousB];
        if (beforeExact.get(block.key).count === 1 && afterExact.get(candidate.key).count === 1 &&
          !afterExact.has(block.key) && !beforeExact.has(candidate.key) &&
          beforeBody.get(bodyOf(block)).count === 1 && afterBody.get(bodyOf(candidate)).count === 1 &&
          looksEdited(block.key, candidate.key)) {
          match(block, candidate, 'modified');
        }
      }
      previousA = endA + 1;
      previousB = endB + 1;
    }
  }

  let beforeStart = 0;
  let afterStart = 0;
  for (const anchor of anchors) {
    compareGap(left.slice(beforeStart, anchor.before.index), right.slice(afterStart, anchor.after.index));
    beforeStart = anchor.before.index + 1;
    afterStart = anchor.after.index + 1;
  }
  compareGap(left.slice(beforeStart), right.slice(afterStart));

  const changes = [];
  const add = (type, a, b) => changes.push({
    id: `D-${String(changes.length + 1).padStart(2, '0')}`,
    type,
    ...(a && { before: a.excerpt }),
    ...(b && { after: b.excerpt }),
  });
  for (const block of left) if (!pairedBefore.has(block.index)) add('deleted', block, null);
  for (const block of right) {
    const pair = pairedAfter.get(block.index);
    if (!pair) add('added', null, block);
    else if (pair.type) add(pair.type, pair.before, block);
  }
  return changes;
}
