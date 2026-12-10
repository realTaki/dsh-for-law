export const name = 'law-consultation';
export const inject = ['tools'];

const BASE_MIN_YUAN = 50;
const BASE_MAX_YUAN = 300;
const MAX_AMOUNT_YUAN = Number.MAX_SAFE_INTEGER;
const DIVORCE_THRESHOLD_YUAN = 200_000;
const PRESERVATION_FLAT_THRESHOLD_YUAN = 1_000;
const PRESERVATION_SECOND_THRESHOLD_YUAN = 100_000;
const PRESERVATION_FLAT_FEN = 3_000;
const PRESERVATION_CAP_FEN = 500_000;
const MODES = ['none', 'monetary', 'non_monetary'];
const FIELDS = ['propertyTotalYuan', 'divorceBaseYuan', 'preservation', 'preservationAmountYuan'];
const RULE = {
  title: '诉讼费用交纳办法（国务院令第481号）',
  acceptance: '第十三条第（二）项第1目',
  preservation: '第十四条第（二）项',
  sourceUrl: 'https://flk.npc.gov.cn/detail?id=ff8080816f3e98bd016f41e1395a015f',
  verification: '编写时已核对国家法律法规数据库的正式文本及有效状态；工具执行时不联网复核。',
};

// With integer-yuan inputs, 0.5% yields half a fen per yuan; round half up to fen.
function halfPercentFen(yuan) {
  return Math.ceil(yuan / 2);
}

function preservationFeeFen(mode, amountYuan) {
  if (mode === 'non_monetary' || amountYuan <= PRESERVATION_FLAT_THRESHOLD_YUAN) {
    return PRESERVATION_FLAT_FEN;
  }
  // 1% of one yuan is one fen. The 30-yuan flat tier is included in the sum.
  const firstBracketFen = Math.min(amountYuan, PRESERVATION_SECOND_THRESHOLD_YUAN) - PRESERVATION_FLAT_THRESHOLD_YUAN;
  const secondBracketFen = halfPercentFen(Math.max(0, amountYuan - PRESERVATION_SECOND_THRESHOLD_YUAN));
  return Math.min(PRESERVATION_CAP_FEN, PRESERVATION_FLAT_FEN + firstBracketFen + secondBracketFen);
}

export function estimateCourtFees(args) {
  const input = {};
  const result = {
    currency: 'CNY',
    feeUnit: 'fen',
    input,
    rule: { ...RULE },
    assumptions: [
      '仅估算中国大陆单件离婚案件受理费及按请求计算的一件财产保全申请费；不含其他费用，不判断费用承担。',
      '不推定当地法院的基准额，也不适用简易程序或其他减免；以受诉法院适用标准和缴费通知为准。',
      '输入为整数元，费用按分四舍五入；保全金额独立于离婚财产分割总额。',
    ],
  };
  const issues = [];
  const issue = (field, kind, message) => issues.push({ field, kind, message });
  const noEstimate = status => ({ status, ...result, issues });

  if (!args || typeof args !== 'object' || Array.isArray(args) ||
      ![null, Object.prototype].includes(Object.getPrototypeOf(args))) {
    issue('arguments', 'invalid', '请提交费用估算参数对象。');
    return noEstimate('invalid_input');
  }
  if (Object.keys(args).some(key => !FIELDS.includes(key))) {
    issue('arguments', 'invalid', '仅接受本工具定义的费用参数。');
  }

  function readYuan(field, min, max, missingMessage) {
    if (!Object.hasOwn(args, field) || args[field] === undefined) {
      if (missingMessage) issue(field, 'missing', missingMessage);
      return;
    }
    const amount = args[field];
    if (!Number.isSafeInteger(amount) || amount < min || amount > max) {
      issue(field, 'invalid', `必须是 ${min} 至 ${max} 之间的整数元。`);
    } else {
      input[field] = amount === 0 ? 0 : amount;
    }
  }

  readYuan('propertyTotalYuan', 0, MAX_AMOUNT_YUAN, '请提供确认的财产分割总额；确认不涉及财产分割时才可填 0。');
  readYuan('divorceBaseYuan', BASE_MIN_YUAN, BASE_MAX_YUAN);
  const preservation = Object.hasOwn(args, 'preservation') && args.preservation !== undefined ? args.preservation : 'none';
  if (!MODES.includes(preservation)) {
    issue('preservation', 'invalid', '保全类型须为 none、monetary 或 non_monetary。');
  } else {
    input.preservation = preservation;
    if (preservation === 'monetary') {
      readYuan('preservationAmountYuan', 0, MAX_AMOUNT_YUAN, '请另行提供保全金额；勿用财产分割总额代替。');
    } else if (Object.hasOwn(args, 'preservationAmountYuan') && args.preservationAmountYuan !== undefined) {
      issue('preservationAmountYuan', 'invalid', '仅在保全类型为 monetary 时填写保全金额。');
    }
  }
  if (issues.length) return noEstimate(issues.some(item => item.kind === 'invalid') ? 'invalid_input' : 'missing_input');

  const { propertyTotalYuan, divorceBaseYuan, preservationAmountYuan } = input;
  const propertySurchargeFen = halfPercentFen(Math.max(0, propertyTotalYuan - DIVORCE_THRESHOLD_YUAN));
  const baseMinFen = 100 * (divorceBaseYuan ?? BASE_MIN_YUAN);
  const baseMaxFen = 100 * (divorceBaseYuan ?? BASE_MAX_YUAN);
  const acceptance = {
    baseMinFen, baseMaxFen, propertySurchargeFen,
    minFen: baseMinFen + propertySurchargeFen,
    maxFen: baseMaxFen + propertySurchargeFen,
  };
  if (preservation === 'none') return { status: 'ok', ...result, acceptance };

  const feeFen = preservationFeeFen(preservation, preservationAmountYuan);
  return {
    status: 'ok', ...result, acceptance,
    preservation: { feeFen },
    combined: { minFen: acceptance.minFen + feeFen, maxFen: acceptance.maxFen + feeFen },
  };
}

const string = { type: 'string' };
const integer = { type: 'integer' };
const preservationType = { ...string, enum: MODES };
const object = (properties, required) => ({ type: 'object', additionalProperties: false, properties, required });
const rangeFen = { minFen: integer, maxFen: integer };
const outputSchema = object({
  status: { ...string, enum: ['ok', 'missing_input', 'invalid_input'] },
  currency: { ...string, const: 'CNY' },
  feeUnit: { ...string, const: 'fen' },
  input: object({
    propertyTotalYuan: integer, divorceBaseYuan: integer, preservation: preservationType, preservationAmountYuan: integer,
  }, []),
  rule: object({ title: string, acceptance: string, preservation: string, sourceUrl: string, verification: string },
    ['title', 'acceptance', 'preservation', 'sourceUrl', 'verification']),
  assumptions: { type: 'array', items: string },
  issues: { type: 'array', items: object({ field: string, kind: { ...string, enum: ['missing', 'invalid'] }, message: string },
    ['field', 'kind', 'message']) },
  acceptance: object({ ...rangeFen, baseMinFen: integer, baseMaxFen: integer, propertySurchargeFen: integer },
    ['minFen', 'maxFen', 'baseMinFen', 'baseMaxFen', 'propertySurchargeFen']),
  preservation: object({ feeFen: integer }, ['feeFen']),
  combined: object(rangeFen, ['minFen', 'maxFen']),
}, ['status', 'currency', 'feeUnit', 'input', 'rule', 'assumptions']);

export function apply(ctx) {
  ctx.tools.register({
    name: 'law_court_fees',
    description: '本地估算中国大陆离婚案件受理费及可选的财产保全申请费，只接收金额和保全类型。结果以人民币分表示，非法院缴费通知。',
    parameters: {
      propertyTotalYuan: { ...integer, description: `涉及分割的财产总额（0 至 ${MAX_AMOUNT_YUAN} 整数元）；确认不分割财产才填 0，金额不明时留空。` },
      divorceBaseYuan: { ...integer, description: '可选：已确认适用的离婚受理费基准额，50 至 300 整数元；未确认时留空，返回区间。' },
      preservation: { ...preservationType, description: '保全类型：none（默认，不计算）、monetary（有保全金额）或 non_monetary（不涉及财产数额，30 元）。' },
      preservationAmountYuan: { ...integer, description: `仅 monetary 时必填：单独确认的实际保全财产金额（0 至 ${MAX_AMOUNT_YUAN} 整数元）；填 0 仍按 30 元计算，未知不要填 0。` },
    },
    isConcurrencySafe: () => true,
    output: {
      schema: outputSchema,
      render: (_args, value) => [{ type: 'text', text: JSON.stringify(value) }],
    },
    async execute(args, exec) {
      exec?.signal?.throwIfAborted();
      return estimateCourtFees(args);
    },
  });
}
