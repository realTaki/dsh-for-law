---
name: law-cross-border
description: 涉外、跨境与海外法域法律事务：涉外合同与英文协议审查、国际商事仲裁与涉外诉讼、跨境数据合规与隐私（GDPR、CCPA、数据出境）、海外知识产权（商标、专利、FTO）、企业出海与境外尽调；按法域与准据法隔离处理。
---

# 涉外与跨境法律实务

本入口专门承载**涉外、跨境、港澳台及单一海外法域**法律事务，与中国大陆法基座隔离，避免普通法或欧美合规规则污染国内实务，也避免把中国大陆法规工具（如 `law_lookup`）误套用到域外法。

## 受理与前置门禁

处理任何涉外任务前，先读取[涉外前置门禁](workflows/jurisdiction-gate.md)，锁定**涉及法域、连接点、管辖／仲裁约定、准据法及工作语言**。不得把用户使用中文当作适用中国大陆法的确认；跨法域检索同步衔接[跨法域检索流程](../law-research/workflows/cross-jurisdiction-research.md)。

## 业务路由

| 用户要做什么 | 先读 |
|---|---|
| 审查涉外合同、英文／双语协议、跨境商事条款（CISG、准据法、仲裁条款等） | [涉外合同审查](branches/cross-border-contract.md) |
| 涉外民商事诉讼、国际商事仲裁（HKIAC／SIAC／ICC／CIETAC 涉外）、域外送达与判决／裁决承认执行 | [涉外争议与国际仲裁](branches/dispute-arbitration.md) |
| 跨境数据合规、GDPR／CCPA／中国数据出境、出口管制与经济制裁、反腐败（FCPA 等） | [跨境合规与数据隐私](branches/compliance-privacy.md) |
| 海外商标布局、续展与驳回复审、PCT／专利 FTO 与跨境知产维权 | [海外知识产权](branches/ip-overseas.md) |
| 企业出海架构、跨境投融资、境外尽调与 ODI／FDI 监管核查 | [企业出海与跨境投融资](branches/outbound-investment.md) |

专项法域细则与模板按需存放于[域外法域参考库](references/README.md)和[涉外模板库](templates/README.md)。纯语言类的法律翻译或文稿润色走 `law-workbench-tasks`；纯中国大陆国内事务回退到对应国内入口（`law-consultation`、`law-contract`、`law-drafting`、`law-compliance`、`law-research`）。

## 交付与边界

- **法源诚实标注**：逐项标明适用法域、条文／案例来源及核验状态；无法回读域外官方原文时写明「本次未取得原文依据」，不编造外国法条、判例或监管口径。
- **复用现有工具与交付面**：DOCX 合同审查、版本对比、网页检索与文件读写直接复用工作台现有工具；长篇分析报告、双语审查矩阵或意见草稿落本地文件并复核后用 `present` 交付到右侧预览，对话区只留核心结论、决定性法域风险、紧急时限与下一步。不自动外发、不代替当地执业律师出具正式域外法律意见。
