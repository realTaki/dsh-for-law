---
name: law-compliance
description: 企业制度与合规审查：逐条审核企业规章、员工手册、考勤奖惩办法或内部管理流程，查条款风险、制定与告知证据；开展中国大陆境内数据合规与个人信息保护影响评估（PIA）、广告与营销文案合规审查、新规差异分析与合规整改底稿编制。
---

# 制度与合规审查

按用户任务分流到对应分支（只读匹配的一项，避免无关上下文污染）：

| 用户怎么说 | 只读这项 | 配套模板／脚本 |
| --- | --- | --- |
| 「审一下员工手册」「这份考勤奖惩办法能不能发布」「帮我逐条看内控制度」 | [制度审查分支](branches/workplace-policy.md) | [用工制度检查清单](references/workplace-policy.md)（DOCX 用 `policy_review_read` / `policy_review_report` 校验） |
| 「写一份 PIA」「这个新功能要做个人信息保护影响评估吗」「查一下隐私政策和产品数据流是不是一致」 | [境内数据合规与 PIA 分支](branches/data-privacy-pia.md) | [PIA 评估报告模板](templates/pia-report.md) · [交付门禁脚本](scripts/compliance_gate.py) |
| 「审一下这份落地页／海报／直播文案」「这些宣传语有没有广告法风险」「能这么写吗」 | [广告与营销文案审查分支](branches/marketing-ad-review.md) | [营销合规报告模板](templates/marketing-review-report.md) · [文案初筛脚本](scripts/ad_claims_prescan.py) · [交付门禁脚本](scripts/compliance_gate.py) |
| 「新规出台了，对比一下我们现有制度有哪些差距」「做个法规差距分析和整改底稿」 | [新规差异分析与整改分支](branches/regulatory-gap.md) | [新规差异与整改底稿模板](templates/regulatory-gap-report.md) · [交付门禁脚本](scripts/compliance_gate.py) |

## 边界与交付约定

- **不越界**：逐条审交易合同走 `law-contract`；只查单一合规依据走 `law-research`；涉及**数据出境／GDPR、出口管制制裁或海外分支合规**转 `law-cross-border`。
- **分开评价文本与证据**：制度文本合规不等于履行了民主制定、公示告知或实际执行程序；工具或脚本校验通过不等于全面合规认证。
- **交付口径**：极短文案修改或单纯方法问答可留在对话；完整审查报告、PIA、长文案审查清单和差距整改底稿落本地可读文件，经对应校验后用 `present` 交付到右侧预览，对话只留优先风险、关键缺口与下一步，不重复全文。
