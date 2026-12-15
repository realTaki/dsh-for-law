# 涉外合同与英文／双语协议审查

用于审查含涉外主体、外国／港澳台准据法、英文或双语文本的商事协议。启动前先走[涉外前置门禁](../workflows/jurisdiction-gate.md)。

## 核心核查维度

1. **准据法与条约适用**：核对 Governing Law 条款、是否排除或适用《联合国国际货物销售合同公约》（CISG）、以及是否触及中国或其他法域的强制性规定。
2. **争议解决与可执行性**：核对仲裁地、仲裁机构（如 HKIAC／SIAC／ICC／CIETAC）、仲裁语言与法院专属管辖条款，评估裁决或判决在对方主要财产所在地的承认与执行可行性（《纽约公约》或双边司法协助条约）。
3. **双语文本一致性**：核对 Prevailing Language 条款，重点比对定义条款、责任上限（Limitation of Liability）、赔偿（Indemnification）、不可抗力与终止权在中英文间的口径差异。
4. **普通法／国际商事高频风险点**：区分 Representations & Warranties、Covenants、Indemnity、Consequential Damages Exclusion、Liquidated Damages vs. Penalty、IP Ownership & License、Sanctions / Export Control Compliance 等条款结构，不直接套用中国法违约金规则做等价替换。
5. **支付、税务与外汇**：核对币种、汇率风险、预提税（Withholding Tax / Gross-up）、跨境结算合规及信用证／保函条件。

## 现有复用参考与工具

- **通用国际商事兜底清单**：按需读取[CUAD 41 类风险清单](../../law-contract/references/cuad-41-checklist.md)、[NDA 审查参考](../../law-contract/references/nda-review.md)、[SaaS-MSA 审查参考](../../law-contract/references/saas-msa-review.md)及[供应商协议审查参考](../../law-contract/references/vendor-agreement-review.md)。
- **DOCX 审查与对比工具**：若用户提供 DOCX 原件并同意当前会话读取，直接沿用 `law-contract` 的 `contract_read`、`contract_review_publish` 或 `contract_diff` 工作流；审查长报告用 `present` 交付，不覆盖原件。

## 已挂载专项指南（按需读取）

- [涉外技术与商事合同谈判指引](../references/us-common-law/tech-contract-negotiation.md)：SaaS／云服务／B2B 技术合同的三档条款立场矩阵（责任上限、IP、赔偿、SLA、付款、保证）、异议应对与条件式让步路线图。
- [跨法域单向保密协议逐条审查指南（One-Way NDA）](../references/us-common-law/cross-border-nda-review.md)：单向 NDA 范围门禁、7 大红旗快速分诊、接收方/披露方双视角逐条修改诉求、默认审批责任人及 M&A/VC 变体提醒。
