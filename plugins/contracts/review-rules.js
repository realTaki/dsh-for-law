// These checks operate on the visible text of one extractDocx snapshot. No rule
// decides what the parties intended, assigns contractual effect, or edits text.
const MAX_QUOTE = 120;
const calendarDate = /(?<![0-9A-Za-z_])([0-9]{4}|[〇零一二三四五六七八九]{4})[\t ]*年[\t ]*([0-9]{1,2}|[〇零一二三四五六七八九十]{1,3})[\t ]*月[\t ]*([0-9]{1,2}|[〇零一二三四五六七八九十]{1,3})[\t ]*[日号]/g;
const separatedDate = /(?<![0-9A-Za-z_./-])([0-9]{4})([-/.])([0-9]{1,2})\2([0-9]{1,2})(?![0-9A-Za-z_/%-]|\.[0-9])/g;
const chineseDigits = '零一二三四五六七八九';

// Fold only one-code-unit width variants, so every match index is still an
// offset into the original text (including tabs, newlines and punctuation).
function fold(text) {
  return text.replace(/[！-～　￥]/g, ch => ch === '　' ? ' ' : ch === '￥' ? '¥' : String.fromCharCode(ch.charCodeAt(0) - 0xfee0));
}

function datePart(text, year = false) {
  if (/^[0-9]+$/.test(text)) return Number(text);
  const digit = ch => ch === '〇' ? 0 : chineseDigits.indexOf(ch);
  if (year) return Number([...text].map(digit).join(''));
  if (text.length === 1 && text !== '十') return digit(text);
  const tens = /^([二三四五六七八九])?十([一二三四五六七八九])?$/.exec(text);
  return tens ? 10 * (tens[1] ? digit(tens[1]) : 1) + (tens[2] ? digit(tens[2]) : 0) : NaN;
}

function inspectDates(text, emit) {
  function check(match, year, month, day, numeric) {
    const before = text.slice(Math.max(0, match.index - 40), match.index);
    const after = text.slice(match.index + match[0].length);
    const context = before.split(/[。!?;\n\r]/).at(-1);
    if (/(?:农历|阴历|旧历|夏历|農曆|陰曆|旧曆)(?:(?!公历|阳历|西历|公曆|陽曆).)*$/.test(context) || /^[ \t]*\([ \t]*(?:农历|阴历|農曆|陰曆)/.test(after)) return;
    if (/(?:示例|例如|不得填写|不能填写)[\t :“"(]*$/.test(context)) return;
    if (numeric && !/(?:日期|时间|期限|有效期|截止|截至|到期|签订|签署|生效|交付|交货|付款|验收|起于|止于|定于|自|至|于|从)[\t :为]*$/.test(context)
      && !(match[2] !== '.' && !before.trim() && /^[ \t。]*$/.test(after))) return;
    const y = datePart(year, true), m = datePart(month), d = datePart(day);
    if (![y, m, d].every(Number.isInteger)) return;
    const feb = y % 4 === 0 && (y % 100 !== 0 || y % 400 === 0) ? 29 : 28;
    if (y && m > 0 && m <= 12 && d > 0 && d <= [31, feb, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][m - 1]) return;
    emit(match.index, match.index + match[0].length, '明显无效日期', '该年月日在公历中不存在；请核对原件和实际约定的日期，不推定应改为哪一天。', 'high');
  }
  for (const match of text.matchAll(calendarDate)) check(match, match[1], match[2], match[3], false);
  for (const match of text.matchAll(separatedDate)) check(match, match[1], match[3], match[4], true);
}

const upperDigits = '零壹贰叁肆伍陆柒捌玖';
const upperNumber = '[壹贰叁肆伍陆柒捌玖]';
const upperToken = '[零〇壹贰貳叁參肆伍陆陸柒捌玖拾佰仟万萬亿億元圆圓角分整正]';
const upperUnits = { 仟: 3, 佰: 2, 拾: 1, '': 0 };
const upperGroup = new RegExp(`(零?)(${upperNumber})([仟佰拾]?)`, 'gy');
const upperFormat = new RegExp(`^(?:([${upperDigits}拾佰仟万亿]+)元)?(?:([${upperDigits}])角)?(?:零?([${upperDigits}])分)?(?:整|正)?$`);
const upperVariants = { '〇': '零', 貳: '贰', 參: '叁', 陸: '陆', 萬: '万', 億: '亿', 圆: '元', 圓: '元' };

function integerYuan(text) {
  if (text === '零') return 0n;
  const sections = text.split(/([亿万])/);
  let yuan = 0n, previousScale = 12;
  for (let i = 0; i < sections.length; i += 2) {
    const section = sections[i];
    // A bare scale or a dangling zero is not a complete spelling.
    if (!section) return i === sections.length - 1 && i > 0 ? yuan : undefined;
    const scale = { 亿: 8, 万: 4, '': 0 }[sections[i + 1] ?? ''];
    if (scale >= previousScale) return undefined;
    let previous = previousScale, sum = 0n;
    upperGroup.lastIndex = 0;
    let end = 0;
    for (let part; (part = upperGroup.exec(section));) {
      const [, zero, digit, unit] = part;
      const power = scale + upperUnits[unit];
      if (power >= previous || (zero && !i && !end)
        || ((i || end) && !zero !== (previous - power === 1))) return undefined;
      previous = power;
      sum += BigInt(upperDigits.indexOf(digit)) * 10n ** BigInt(upperUnits[unit]);
      end = upperGroup.lastIndex;
    }
    if (end !== section.length) return undefined;
    yuan += sum * 10n ** BigInt(scale);
    previousScale = previous;
  }
  return yuan;
}

function upperCents(token) {
  const match = upperFormat.exec(token.replace(/[〇貳參陸萬億圆圓]/g, ch => upperVariants[ch]));
  if (!match || !match.slice(1).some(Boolean) || (match[3] && /[整正]$/.test(token))) return undefined;
  const yuan = match[1] ? integerYuan(match[1]) : 0n;
  if (yuan === undefined) return undefined;
  return yuan * 100n + BigInt((match[2] ? upperDigits.indexOf(match[2]) : 0) * 10 + (match[3] ? upperDigits.indexOf(match[3]) : 0));
}

const currency = '(?:人民币|人民幣|RMB|CNY|¥)';
const arabicMoney = '(?:[0-9]{1,3}(?:,[0-9]{3}){1,5}|[0-9]{1,18})(?:\\.[0-9]{1,2})?(?![0-9]|[.,][0-9]|\\.[.,])';
const upperMoney = new RegExp(`^[\\t ]*(${currency})?[\\t ]*(${upperToken}{1,48})(?!${upperToken})`, 'i');
const lowerMoney = new RegExp(`^[\\t ]*(${currency})?[\\t ]*(${arabicMoney})(?:[\\t ]*([元圆圓]))?`, 'i');
const labelTail = new RegExp(`^[\\t ]*(?:金额[\\t ]*)?(?:${currency}[\\t ]*)?\\)?[\\t ]*[:=]?[\\t ]*`, 'i');
const amountBridge = new RegExp(`^[\\t ,、()]*?(?:${currency}[\\t ]*\\(?[\\t ]*)?$`, 'i');
const amountEnd = /^[\t ]*(?:$|[,、)]|\.(?![0-9.]))/;
const foreignCurrency = /外币|美元|美金|港[元币幣]|日[元圆圓币幣]|欧[元圆圓]|英镑|新台币|澳元|加元|(?:USD|HKD|JPY|EUR|GBP|TWD|AUD|CAD)\b|[$€£]/i;
const unmarkedUpper = new RegExp(`(?:人民币|人民幣|RMB|CNY)[\\t :]*(?=${upperToken})`, 'gi');

function readMoney(clause, pos, isUpper, marked) {
  if (marked) pos += labelTail.exec(clause.slice(pos))[0].length;
  const match = (isUpper ? upperMoney : lowerMoney).exec(clause.slice(pos));
  if (!match) return undefined;
  let cents;
  if (isUpper) cents = upperCents(match[2]);
  else {
    const [yuan, fraction = ''] = match[2].replaceAll(',', '').split('.');
    cents = BigInt(yuan) * 100n + BigInt(fraction.padEnd(2, '0'));
  }
  return cents === undefined ? undefined : { cents, end: pos + match[0].length, currency: Boolean(match[1] || match[3]) };
}

function inspectAmounts(text, emit) {
  // Do not cross a paragraph, hard line break or sentence/semicolon, and do not
  // pick one pair from a clause containing competing amount labels.
  for (const { 0: clause, index } of text.matchAll(/[^。!?;\r\n]+/g)) {
    if (foreignCurrency.test(clause)) continue;
    const labels = [...clause.matchAll(/大写|小写/g)];
    let first, second, start, end;
    if (labels.length === 2 && labels[0][0] !== labels[1][0]) {
      const [a, b] = labels;
      first = readMoney(clause, a.index + 2, a[0] === '大写', true);
      second = readMoney(clause, b.index + 2, b[0] === '大写', true);
      if (!first || !second || first.end > b.index || !amountBridge.test(clause.slice(first.end, b.index))) continue;
      start = a.index;
      end = second.end;
    } else if (!labels.length || (labels.length === 1 && labels[0][0] === '大写')) {
      if (labels.length) {
        start = labels[0].index;
        first = readMoney(clause, start + 2, true, true);
      } else {
        const candidates = [...clause.matchAll(unmarkedUpper)];
        if (candidates.length !== 1) continue;
        start = candidates[0].index;
        first = readMoney(clause, start + candidates[0][0].length, true, false);
      }
      if (!first) continue;
      // Common form: 人民币壹佰元整（￥100.00）. Require an explicit
      // currency marker or yuan unit rather than pairing a bare number.
      const open = /^[\t ,]*\(/.exec(clause.slice(first.end));
      if (!open) continue;
      second = readMoney(clause, first.end + open[0].length, false, false);
      if (!second?.currency || !/^[\t ]*\)/.test(clause.slice(second.end))) continue;
      end = second.end;
    } else continue;
    if (!amountEnd.test(clause.slice(end)) || first.cents === second.cents) continue;
    if (clause[start - 1] === '(') start--;
    end += /^[\t ]*\)/.exec(clause.slice(end))?.[0].length ?? 0;
    emit(index + start, index + end, '人民币大写与小写金额不一致', '同一处明确配对的人民币大写与小写金额数值不同；请核对价款口径和附件，不推定其中哪一项为准。', 'high');
  }
}

const party = '(?:甲方|乙方|丙方|丁方|买方|卖方|采购方|采购人|供货方|供应方|供应商|供方|需方|购货方|买受人|出卖人|委托方|受托方)';
const identity = '(?:统一社会信用代码|社会信用代码|纳税人识别号|营业执照号码|法定代表人|授权代表|公司名称|企业名称|单位名称|主体名称)';
const contact = '(?:通讯地址|通信地址|联系地址|注册地址|联系(?:人|电话|方式)|地址|电话|开户银行|开户行|银行账[户号]|账号|电子邮箱)';
const partyField = `(?:${party}(?:[\\t ]*\\(${party}\\))?(?:[\\t ]*(?:${identity}|${contact}|名称|全称))?|${identity}|${contact})`;
const fieldStart = new RegExp(`(?:^|(?<=[\\t ，,、;\\r\\n。]))(${partyField})[\\t ]*:`, 'g');
const identityField = new RegExp(`^(?:${party}|${identity})`);
const anyField = new RegExp(`^[\\t ]*${partyField}[\\t ]*:`);
const tableFieldLabel = new RegExp(`^[\\t ]*(${partyField})[\\t ]*:?[\\t ]*$`);
const tableCell = /^(表 [0-9]+ · 行 [0-9]+ · 单元格 )([0-9]+) · 段 [0-9]+$/;
const blankGlyphs = /^(?:[_﹏]+|[-—–]{2,}|[.．·…]{2,}|□+|待(?:填(?:写)?|补(?:充)?|完善)|未填写|请填写)$/;
const blankBrackets = /^(?:\(([\s\S]*)\)|\[([\s\S]*)\]|【([\s\S]*)】|〔([\s\S]*)〕)$/;
function isPlaceholder(value) {
  if (blankGlyphs.test(value)) return true;
  const brackets = blankBrackets.exec(value);
  const inner = brackets?.slice(1).find(v => v !== undefined)?.trim();
  return inner === '' || (inner !== undefined && blankGlyphs.test(inner));
}

function inspectParties(text, block, previous, next, emit) {
  // The extractor does not return empty cells. A table label alone proves
  // nothing; only use a visible placeholder in the immediately adjacent cell.
  if (previous && isPlaceholder(text.trim()) && tableFieldLabel.test(fold(previous.text))) {
    const labelCell = tableCell.exec(previous.location), valueCell = tableCell.exec(block.location);
    if (labelCell && valueCell && labelCell[1] === valueCell[1] && Number(labelCell[2]) + 1 === Number(valueCell[2])) {
      const start = text.length - text.trimStart().length;
      emit(start, text.trimEnd().length, '主体信息明显留白', `同一行相邻单元格的主体或联系字段仅见占位符（字段标签：${previous.location}）；请核对原表和签约资料。`, 'medium');
    }
  }
  const fields = [...text.matchAll(fieldStart)];
  for (let i = 0; i < fields.length; i++) {
    const field = fields[i];
    const valueStart = field.index + field[0].length;
    const following = fields[i + 1];
    const rest = text.slice(valueStart, following?.index);
    const cut = rest.search(/[,、;\r\n。]/);
    const value = (cut < 0 ? rest : rest.slice(0, cut)).trimEnd();
    const trueBlank = !value.trim() && identityField.test(field[1])
      && /^[\t ,、;\r\n。]*$/.test(rest)
      && (following || (!block.location.startsWith('表 ') && (!next || anyField.test(fold(next.text)))));
    if (!(value.trim() ? isPlaceholder(value.trim()) : trueBlank)) continue;
    emit(field.index, valueStart + value.length, '主体信息明显留白', '该主体或联系字段可见留白或占位符；请核对原件、相邻表格及签约资料后确认是否需要补齐。', 'medium');
  }
}

const arbitration = /(?:(?:提交|提请|交由|向)[^,、;\r\n或]{0,28}?(?:仲裁委员会|仲裁中心|仲裁机构)[\t ]*(?:申请|进行)?仲裁|(?:提交|提请|交由)[^,、;\r\n或]{0,28}?(?:仲裁委员会|仲裁中心|仲裁机构)|(?:提交|提请|申请|选择|进行|通过)仲裁)/g;
const lawsuit = /(?:(?:向|由|提交)[^,、;\r\n或]{0,32}?(?:人民法院|法院)[\t ]*(?:提起(?:民事)?诉讼|起诉|诉讼|管辖|审理)|提起(?:民事)?诉讼|起诉)/g;
const routeJoin = /^[\t ,、;]*(?:或(?:者)?|亦可(?:以)?|也可(?:以)?|并可(?:以)?|同时(?:可(?:以)?)?|还可(?:以)?|以及|并|及|和)?[\t ,、;]*(?:(?:任何一方|任一方|甲方|乙方|双方)?(?:均有权|均可|有权|应当|应|可(?:以)?))?[\t ]*$/;
const routeException = /(?:不得|无权|不予|不应|不能|不可|不向|不适用|禁止|放弃|仅限|除非|除外|否则|撤销|执行|保全|不服|无法|无效|未能|未予|另一(?:类|项))/;
const parallel = '(?:仲裁(?:或(?:者)?|、|及)诉讼|诉讼(?:或(?:者)?|、|及)仲裁)';
const simpleRoutes = new RegExp(`(?:争议|纠纷)[^,、;]{0,12}?(?:选择|通过)${parallel}(?:的方式)?解决|(?:争议|纠纷)解决(?:方式)?[\\t ]*:[\\t ]*${parallel}(?=[\\t ]*(?:$|[,;]))`);

function inspectDisputes(text, emit) {
  for (const { 0: clause, index } of text.matchAll(/[^。!?\r\n]+/g)) {
    if (routeException.test(clause)) continue;
    const issue = (start, end) => emit(index + start, index + end, '仲裁与诉讼路径并列线索', '同一处文字列出仲裁和诉讼路径；请结合完整条款、适用范围、法域和时点复核，不据此判断约定效力。', 'medium');
    const simple = simpleRoutes.exec(clause);
    if (simple) { issue(simple.index, simple.index + simple[0].length); continue; }
    const routes = [...clause.matchAll(arbitration)].map(match => ({ match, kind: 'a' }))
      .concat([...clause.matchAll(lawsuit)].map(match => ({ match, kind: 's' })))
      .sort((a, b) => a.match.index - b.match.index);
    for (let i = 1; i < routes.length; i++) {
      const a = routes[i - 1], b = routes[i];
      const end = a.match.index + a.match[0].length;
      if (a.kind !== b.kind && end < b.match.index && routeJoin.test(clause.slice(end, b.match.index))) {
        issue(a.match.index, b.match.index + b.match[0].length);
        break;
      }
    }
  }
}

export function inspectContract(blocks) {
  return blocks.flatMap((block, i) => {
    const findings = [];
    const emit = (start, end, title, reason, level) => {
      if (end <= start || end - start > MAX_QUOTE) return;
      findings.push({ start, finding: { location: block.location, quote: block.text.slice(start, end), title, reason, level } });
    };
    const text = fold(block.text);
    inspectDates(text, emit);
    inspectAmounts(text, emit);
    inspectParties(text, block, blocks[i - 1], blocks[i + 1], emit);
    inspectDisputes(text, emit);
    return findings.sort((a, b) => a.start - b.start).map(({ finding }) => finding);
  });
}
