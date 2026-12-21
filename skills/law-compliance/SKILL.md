---
name: law-compliance
description: 企业制度与合规审查：逐条审核企业规章、员工手册、考勤奖惩办法或内部管理流程，查条款风险、制定与告知证据；开展中国大陆境内数据合规与个人信息保护影响评估（PIA）、广告与营销文案合规审查、新规差距整改与新旧制度逐条差异分析、食品安全与标签广告审核、基金会与慈善组织透明审计，以及企业外发内容法律护栏预检。
---

# 制度与合规审查

按用户任务分流到对应分支（只读匹配的一项，避免无关上下文污染）：

| 用户怎么说 | 只读这项 | 配套模板／脚本 |
| --- | --- | --- |
| 「审一下员工手册」「这份考勤奖惩办法能不能发布」「帮我逐条看内控制度」 | [制度审查分支](branches/workplace-policy.md) | [用工制度检查清单](references/workplace-policy.md)（DOCX 用 `policy_review_read` / `policy_review_report` 校验） |
| 「写一份 PIA」「这个新功能要做个人信息保护影响评估吗」「查一下隐私政策和产品数据流是不是一致」 | [境内数据合规与 PIA 分支](branches/data-privacy-pia.md) | [PIA 报告模板](templates/pia-report.md) / [Word](templates/pia-report.docx) · [交付门禁脚本](scripts/compliance_gate.py) |
| 「审一下这份落地页／海报／直播文案」「这些宣传语有没有广告法风险」「能这么写吗」 | [广告与营销文案审查分支](branches/marketing-ad-review.md) | [营销合规报告模板](templates/marketing-review-report.md) / [Word](templates/marketing-review-report.docx) · [文案初筛脚本](scripts/ad_claims_prescan.py) · [交付门禁脚本](scripts/compliance_gate.py) |
| 「新规出台了，对比一下我们现有制度有哪些差距」「做个法规差距分析和整改底稿」 | [新规差异分析与整改分支](branches/regulatory-gap.md) | [新规差异与整改底稿模板](templates/regulatory-gap-report.md) / [Word](templates/regulatory-gap-report.docx) · [交付门禁脚本](scripts/compliance_gate.py) |
| 「对比新旧版制度/政策有哪些变化」「新版手册影响哪些业务流程和 SOP」 | [新旧制度逐条差异分析分支](branches/policy-delta-review.md) | [制度差异报告模板](templates/policy-delta-report.md) / [Word](templates/policy-delta-report.docx) · [逐条比对脚本](scripts/policy_delta_diff.py) · [交付门禁脚本](scripts/compliance_gate.py) |
| 「审一下这款食品标签/营养成分表/添加剂」「食品饮料广告合规审核」「查一下 SC 许可或进出口标签」 | [食品安全与标签广告合规分支](branches/food-safety.md) | [食品安全审核报告模板](templates/food-safety-review-report.md) / [Word](templates/food-safety-review-report.docx) · [标签文案初筛脚本](scripts/food_label_prescan.py) · [交付门禁脚本](scripts/compliance_gate.py) |
| 「审计这家基金会的信息公开和透明度」「查一下公益支出比例、管理费和募捐成本合规吗」 | [基金会透明审计分支](branches/foundation-transparency-audit.md) | [审计报告模板](templates/foundation-audit-report.md) / [Word](templates/foundation-audit-report.docx) / [HTML](templates/foundation-audit-report.html) · [财务核算脚本](scripts/foundation_audit/financial_calculator.py) · [HTML 报告生成脚本](scripts/foundation_audit/generate_report.py) |
| 「发这条公告/推文/群发邮件前先过一遍法律护栏」「检查有没有诽谤、隐私泄露或违规收益承诺」 | [企业外发法律护栏分支](branches/outbound-legal-guardrails.md) | [外发预检报告模板](templates/outbound-guardrail-review.md) / [Word](templates/outbound-guardrail-review.docx) · [外发护栏预检脚本](scripts/outbound_guardrails/check_enterprise_guardrails.py) |
| 「做个中国税务筹划或交易税务尽调」「算一下个税/企所税/土增税/印花税」「写税务行政复议申请书」 | [中国财税合规与税务争议分支](branches/china-tax-compliance.md) | [税率详表](references/china-tax/tax-rates.md) · [合规尽调清单](references/china-tax/compliance-checklist.md) · [筹划/意见书/复议双格式模板](templates/tax-planning-report.md) · [确定性税额核算脚本](scripts/china_tax_calc.py) |
| 「卖 USDT 银行卡被公安冻结怎么办」「稳定币跨境收款/RWA/OTC 刑事与合规风险」「整理冻卡申诉材料」 | [Web3 与数字资产合规分支](branches/web3-digital-assets.md) | [意图与踩坑红线](references/web3-digital-assets/intent-and-pitfalls.md) · [冻卡申诉包模板](templates/frozen-card-response-pack.md) / [Word](templates/frozen-card-response-pack.docx) · [材料与流水校验脚本](scripts/web3_evidence_check.py) |
| 「审一下税务行政处罚告知书/决定书」「查 2026 版全国税务裁量基准和首违不罚」「测算涉税罚款区间」 | [税务行政处罚裁量审查分支](branches/tax-penalty-review.md) | [审查与申辩模板](templates/tax-penalty-review-report.md) · [离线66事项裁量引擎](scripts/tax_penalty_review/scripts/review.py) |
| 「用户发来查阅/复制/删除个人信息请求（DSAR）怎么回」「算个保法/GDPR 回复截止日和豁免」 | [个人信息主体权利请求（DSAR）响应分支](branches/dsar-response.md) | [双层响应工作包模板](templates/dsar-response-pack.md) · [DSAR 期限与升级脚本](scripts/dsar_deadline_calc.py) |
| 「查一下项目依赖/SBOM 的开源许可证合规」「GPL/AGPL/LGPL/SSPL 会不会传染」「自有代码开源前检查」 | [开源软件许可证合规审查分支](branches/oss-license-review.md) | [开源审查备忘录模板](templates/oss-review-memo.md) · [许可证初筛脚本](scripts/oss_license_prescan.py) |

## 边界与交付约定

- **不越界**：逐条审交易合同走 `law-contract`；只查单一合规依据走 `law-research`；涉及**数据出境／GDPR、出口管制制裁或海外分支合规**转 `law-cross-border`。
- **分开评价文本与证据**：制度文本合规不等于履行了民主制定、公示告知或实际执行程序；工具或脚本校验通过不等于全面合规认证。
- **脚本先验、双格式交付**：凡有对应初筛/比对/核算脚本的分支，先跑确定性脚本抓取硬错误与数值阈值，再做人工法务复核；完整报告同时备好 `.md` 源稿与 `.docx`（或可视化 `.html`），经门禁校验后用 `present` 推送右侧预览，对话只留优先风险、关键缺口与下一步。
