# 案件输入与输出（schema_version 1.0）

## 运行方式

Python 3.9 或更新版本，仅使用标准库，无安装依赖，无联网、密钥、上传、遥测。脚本只读取用户显式传入的本地案件文件与自身目录下的规则库；不会读取整个目录、环境变量、浏览器或税务系统。模型负责提出待核事实，人工核对来源后确认；脚本不能核验凭证真伪，也不自动访问证据文件或网址。

```shell
python scripts/review.py list
python scripts/review.py search "未按照规定的期限"
python scripts/review.py show 30
python scripts/review.py validate examples/social-insurance-unknown-serious.json
python scripts/review.py evaluate examples/social-insurance-unknown-serious.json
python scripts/review.py calculate examples/human-confirmed-tax-multiple.json
python scripts/review.py coverage
python -m unittest discover -s tests -v
```

从其他工作目录执行也可以：把脚本和案件路径写成绝对路径，路径含空格时加引号。Windows 可用 `py -3` 代替 `python`，中文JSON输出编码为 UTF-8。不要移动脚本脱离本包。退出码 0 表示成功产生辅助结果，**不表示证据或法律审查通过**；退出码 2 表示输入/规则错误。标准输出均为 JSON；命令行帮助是文字。

## 顶层

- `schema_version`: 固定字符串 `"1.0"`
- `item_id`: 1–66 整数。每份输入只对应一个事项，不自动认定竞合或累计多项罚款
- `assessment_date`: 可选 `YYYY-MM-DD`；默认运行时 UTC 日期。指定未来日期只代表假设未来评估，输出 `future_assessment_assumption: true`，不得伪装实际已生效
- `facts`: 事实对象，字段见下文；只接受明确列出的字段以防拼写错误
- `proposed_facts`: 可选，模型/OCR提取的原始候选；程序完全忽略，不参与归类或计算
- 其他顶层元信息（如`case_id`）可以保留，但不参与判断

```json
{
  "schema_version": "1.0",
  "item_id": 30,
  "assessment_date": "2026-11-20",
  "facts": {
    "unpaid_amount": {
      "status": "confirmed",
      "value": "800000.00",
      "confirmed_by": "human",
      "evidence": [{"source": "欠费核对表", "locator": "第1页第3行", "quote": "欠缴社会保险费800000元"}]
    },
    "other_serious": {"status": "unknown"}
  },
  "proposed_facts": {"模型初提的其他严重情节": false}
}
```

每个事实必须使用对象：

- `status`: `confirmed`已确认、`unknown`待核实、`disputed`有争议
- `value`: 已确认事实必填且不可为null；布尔只接受 JSON `true` / `false`，拒绝`"false"`、0、1。金额使用非负有限十进制字符串或整数，拒绝JSON浮点、负数、指数、逗号、NaN；最长60字符，计算保留精确十进制，不自动做货币舍入
- `confirmed_by`: 已确认事实必须是`human`；它是调用者的人工作业声明，不是数字签名或鉴真机制。不得由模型在缺证据时自行填入
- `evidence`: 已确认事实必须提供非空列表，每条包含非空`source`材料名称/编号、`locator`页码/行号/段号、`quote`所据原文；仅模型结论或“未见记载”不能证明不存在
- unknown/disputed 即使提供value也不参与计算，绝不降格为false

## 所有事项的公共字段

| 字段 | 类型 | 含义 |
|---|---|---|
| conduct_date | 日期 | 本案行为开始/发生日；不能只填决定日期 |
| conduct_end_date | 日期 | 行为终止日；一次性行为与发生日相同；持续或跨施行日须人工法律判断 |
| decision_date | 日期 | 实际或拟决定日（拟日期须在证据说明） |
| discovery_date | 日期 | 发现日，留作时效审查；本版不自动判断所有追责时效 |
| selected_tier | 字符串 | 人工确认的阶次id（如`30-2`）或唯一阶次名；calculate必填 |
| subject_type | 枚举 | `个人`、`单位`、`机构`、`人员`、`主责任主体`、`直接责任人员`、`涉税专业服务机构`、`涉税服务人员`、`税务代理人`。多个主体标准必须按原文分别算，不相加；个人含自然人、个体工商户 |
| calculation_base | 金额 | 非重点事项倍数标准的计罚基数；必须与该标准对象一致 |
| calculation_base_description | 字符串 | 人工说明基数对象、期间和原文对应；倍数计算必需 |
| not_punished_under_other_laws | 布尔 | 第65项“未按照相关法律法规被处罚”前提 |
| statutory_no_penalty_reviewed | 布尔 | 已审查法定不予处罚；为true不代表一定可罚 |
| leniency_reviewed | 布尔 | 已审查从轻、减轻及应当/可以等法定规则 |
| same_act_multiple_fines_reviewed | 布尔 | 已审查同一行为不得重复罚款及规范竞合 |
| legal_review_note | 字符串 | 保留人工法律审查说明，不改变脚本门禁 |

日期门禁：2026-11-1前决定不适用新表；评估日11-1前仅未生效预览；缺行为/终止/决定日期则待核；施行前或跨施行日行为始终交回旧法和有利例外比较，本包不含完整历史地方基准。全程不会自动给“最终适用获准”。

## 16/17：逾期申报候选推理

- `offense_established`（布尔）：人工确认对应申报义务、主体及行为构成
- `corrected_before_discovery`（布尔）：发现前主动改正
- `corrected_within_order_deadline`（布尔）：责令改正期限内改正
- `uncorrected_after_order_deadline`（布尔）：未在责令改正期限内改正；送达、日期、改正内容须核实
- `harm_minor`（布尔）：危害后果轻微；不能由缺记载推断
- `correction_after_abnormal_over_3_months`（布尔）：在被认定非正常户超过3个月期间改正，完整条件须人工核实
- `refuses_correction`、`other_serious`（布尔）：需有证据的人工作业结论
- `history_complete`（布尔）：已完整取得本自然年截至本次行为前的税管系统同一项违法记录；不是仅有处罚决定历史
- `history_events`（列表）：本次行为之前的税管系统记录，不含本次；date为违法行为日期或经人工确认适于法律计次的日期，不能直接用系统录入日或决定日代替；每条`{"record_id":"唯一编号","date":"2026-05-01","item_id":16}`。程序仅计同项同自然年、早于本次的记录；同日记录须人工核对先后，不自动确定首次
- `late_filing_events`（列表）：本次处罚处理范围内每条`{"period_key":"2026-11月度申报期","tax_type":"增值税","due_date":"2026-11-16"}`；due_date可选；同period_key合并税种计一次，**period_key必须由人工规范化**，不能把多个实际不同申报期写成同一名称
- `count_scope_confirmed`（布尔）：人工确认本次按次累计范围及封顶范围
- `count_scope_description`（字符串）：明确本次处理的期间与事件范围

次数统计与自然年首次是两个不同计算；不得用本案逾期数量冒充全年历史。若一次处理多个申报期，即使本案前系统无既往记录，也不得把整批视为自然年首次；程序保留轻微待核，须逐独立行为拆分并审查不罚范围。原表仅称累计上限，封顶统计范围须人工核实，不擅自固定为单案或全年；脚本依人工确认的范围计算。16与17分开处理。轻微、较轻等原文条件有交叠，程序如实列候选，先审不罚，绝不自动挑最高档。

## 25/30：欠缴前提与金额

- `offense_established`、`payment_order_issued`、`payment_deadline_expired`、`unpaid_after_deadline`（布尔）：分别为事项构成、依法责令限缴及送达、期限届满、届满仍未缴。四项均应核实，欠费本身不足以进入罚款
- `unpaid_amount`（金额）：不缴/少缴税款或社保费；须大于0。作为这两事项的计罚基数
- `total_due`（金额，仅30）：同主体、同期间、同险种口径应缴社保费，须大于0且不小于欠缴额；不是已缴额、工资或不明分母
- `other_serious`（布尔）：未知会保留严重条件分支，不能一概按金额较低档结束

25只有50万/500万金额门槛，**无30%比例门槛**；各阶次“可以处”保留。30先按金额与比例候选，30%用欠缴×100与应缴×30精确比较，不先四舍五入。30不满50万元的金额条件不依赖比例，但分母缺失仍提示口径需核查。罚款与追缴本金、滞纳金分开列出；滞纳金不在本版计算，不能把一段金额乘天数代替分段明细审查。

## 66：平台报送

- `offense_established`、`corrected_before_discovery`、`corrected_within_order_deadline`、`uncorrected_after_order_deadline`（布尔）：按第十条和送达、期限材料分别确认
- `no_harm`（布尔）：确认**没有**造成危害后果；与16/17的`harm_minor`不同
- `platform_window_anchor`（日期）：连续12个月累计的截止锚点
- `platform_window_anchor_confirmed`（布尔）：人工确认使用该锚点的法律口径，程序不擅定发现日或决定日
- `platform_established_date`（日期）：平台存续起点
- `platform_rolling_history_complete`、`platform_lifetime_history_complete`（布尔）：分别确认相应期间完整税管系统同项记录
- `platform_events`（列表，**包含本案**）：每条`{"record_id":"唯一记录号","date":"2026-11-05","types":["迟报","漏报"]}`；date为违法行为日期或经人工确认适于法律计次的日期，不能未经判断用系统录入/处罚决定日期代替。类型可为`迟报/漏报/瞒报/谎报/拒绝报送/其他`。同一记录同时含迟报和漏报只计一次；不同报表、店铺不能未经核实当独立违法记录
- `platform_income_manipulation`（布尔）：严重（三）整组行为及导致报送失真的因果条件
- `platform_fabrication`（布尔）：严重（四）整组行为及导致报送失真的因果条件
- `platform_violent_refusal`（布尔）：严重（五）暴力、威胁、公开抵制等拒报
- `platform_other_serious`（布尔）：严重（六），不能以未知作否

迟报/漏报按连续12个月，瞒报/谎报按存续期，均不是自然年。程序用日期回溯12个日历月（月底截到对应月份末日），若起算端点记录恰好改变“2次”门槛，则输出待人工核验，不能悄悄定含/不含。已经确定两条内部记录可作为候选；不足两条而完整性未确认则仍待核。严重还须责令改正仍不改正，金额之外另列**责令停业整顿**。及时改正但危害条件不同可能涉及法源衔接，程序不自动升级罚款。

## 输出读取顺序

1. `version_gate`：先看时效版本；旧法待比较或未生效时，下面金额只有参考/预览意义
2. `coverage`：`structured_candidate_review`仅5项有条件化事实推理；`reference_only`仅查原文；`human_confirmed_tier`仅核算人工选档
3. `missing_facts`和`confirmed_facts_and_evidence`：逐项补证，不把有争议值作事实
4. `candidates`：`confirmed_candidate`已确认条件候选、`pending_facts`条件仍待证、`excluded`已确认事实排除该档；**候选不等于最终适用**
5. `conflict_review`：多个候选/未排除更重或不罚候选，均不自动排序
6. `conditional_calculations`：明确“如果该档被依法选中”的区间，条件尚未满足也可能列出，不能当已应处罚
7. `selected_tier_calculation`：人工确认选档的算术；若与已确认事实相冲突，拒绝该档金额
8. `source`和每档`source`：Excel一基行号与合并区域可回溯；同时保留法律依据及补充规则原文

区间含端点遵附注1；“以下”仅上限时下限为null，绝不擅自补0元；固定标准输出相同min/max。无罚款阶次fine为null并说明不予处罚候选。多主体分别计算，没收/销毁/停业并列保留而不转换为罚款或相加。即使269阶次标准均可解析，也不表示269阶次自动合法适用。
