# 复杂诉讼七步分析法与内参级证据矩阵建模

> 来源归档：改编自 `pro-legal-strategist-v2`，与本库 [诉讼应诉与证据映射](litigation-response.md)、[案由要件指南](../references/litigation-elements.md) 及 [诉讼可视化](../../tasks/writing-and-output/litigation-viz.md) 深度联动。

## 适用范围

- 适用：疑难复杂民商事、公司控制权、金融资管、建工、知产或涉监管重大争议案件的前期全盘建模、攻防沙盘推演、内参级证据矩阵搭建与 Bad Facts 压力测试。
- 简单咨询或单一程序应诉优先走 [诉讼应诉与证据映射](litigation-response.md) 或常规咨询流程，避免过度工程化。

## 配套模板与确定性脚本

- **双格式模板**：[诉讼七步分析与证据矩阵报告](../templates/litigation-strategy-matrix.md) / [Word](../templates/litigation-strategy-matrix.docx)
- **证据矩阵确定性校验与可视化导出脚本（必跑）**：`scripts/evidence_matrix_validator.py`（零依赖 Python 3.9+，自动校验：① 是否存在“无证据支撑的核心要件”、② 孤立未映射证据、③ 事实时间轴倒置、④ 是否遗漏 Bad Facts 压力测试、⑤ PII 敏感信息残留扫描，并支持 `--export-viz` 一键生成 [诉讼可视化](../../tasks/writing-and-output/litigation-viz.md) 兼容的 5 视图 JSON）。
- **时效与身份核验脚本**：`scripts/limitation_period_calc.py`（核查诉讼时效/除斥期间与主体身份数据一致性）。

## 七步分析法执行标准（严禁跳步）

### 第一步：事实建模（Fact Modeling）
1. **时间轴建模**：严格按 `YYYY-MM-DD` 升序排列全部关键节点，区分「有书证/客观记录支撑」与「当事人单方陈述」，标注每一节点的法律意义（合同成立、履行障碍、违约起算、催告中断时效等）。
2. **法律主体建模**：拆解原告、被告、第三人、担保人、实际控制人、监管/行政机关与第三方机构，核明主体存续状态、签约权限与责任承担能力（偿付能力/资产线索）。

### 第二步：法律关系图谱（Legal Relationship Mapping）
- 梳理多层嵌套法律关系（主合同 vs 担保合同、基础买卖 vs 票据/保理、内部股东协议 vs 外部债权债务、民事违约 vs 行政/刑事交叉）。
- 明确是否存在**请求权竞合**（违约责任 vs 侵权责任、缔约过失 vs 合同无效返还）及**管辖冲突**（约定管辖 vs 专属管辖 vs 仲裁条款效力）。

### 第三步：构成要件拆解（Element Decomposition）
- 依据现行有效法条与最高院司法解释，将我方主位请求、备位请求及对方抗辩逐项拆解为**可证明的原子要件**（主体适格、合同有效、履行完毕、违约行为、损失数额、因果关系、未超诉讼时效等），严禁笼统写成“对方构成违约”。

### 第四步：证据映射（Evidence Mapping）
- 建立 `证据编号 ↔ 原子要件` 双向映射，逐项标注证据形式（书证原件/复印件、电子数据/原始载体、证人证言、鉴定意见）、证明力评级（强/中/弱）与“三性”瑕疵预判（真实性/合法性/关联性）。
- **硬门禁**：任一核心要件若处于 `无证据支撑` 或仅依赖 `孤立单方陈述`，必须在矩阵中标红 `CRITICAL_GAP` 并给出补强路径（调取令、公证保全、行为保全、审计鉴定等）。

### 第五步：内参级证据矩阵（Evidence Matrix）
- 使用 [诉讼七步分析与证据矩阵报告](../templates/litigation-strategy-matrix.md) 固化完整矩阵，采用 **IRAC（Issue 争点 / Rule 规则 / Application 涵摄 / Conclusion 结论）** 结构逐争点展开，不以单一胜诉率替代分争点推演。
- 运行 `scripts/evidence_matrix_validator.py` 校验结构化 JSON（或导出 `litigation-viz` 交互式 HTML 图谱交付客户/合伙人）。

### 第六步：Bad Facts 压力测试（不可省略！）
- 强制站在对方律师与承办法官视角，列举至少 3 项对己方最不利的事实（Bad Facts）或程序雷区（如签字人无授权、验收超期未提异议、往来微信含不利自认、时效临近或已过、资金流水与合同主体不一致）。
- 对每项 Bad Fact 必须写明：① 对方可能的攻击路径、② 最坏后果测算、③ 己方预防/隔离/止损预案。

### 第七步：诉讼策略与行动路线（Strategy & Execution）
- 分层制定：**主位策略**（全额胜诉路径）、**备位策略**（退守保底路径）、**财产保全与执行前置方案**（先查后保、防转移资产）、**调解/和解底线与谈判筹码**。
- 同步跑 [Logic Doctor 五维自检](../references/logic-doctor-and-limitations.md) 与 `scripts/limitation_period_calc.py` 复核时效，严禁作出胜诉承诺。

## 交付约定

- 完整内参报告落盘为 `.md` 与 `.docx`，如客户需要可视化汇报同步用 `--export-viz` 衔接 `litigation-viz` 输出单文件离线 HTML，用 `present` 交付右侧预览；对话区仅汇报核心定性、关键证据缺口、致命 Bad Facts 与立即行动项。
