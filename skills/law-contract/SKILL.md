---
name: law-contract
description: 审查合同或协议：单份合同查风险、合同版本对比、找出两版改动、审核可复用模板或按模板审稿、对照主合同审补充协议。提供原文定位和修改建议。
---

# 合同审查

先按**用户要审的对象和成果**选择一条分支。不要因为碰巧有两份文件就按版本对比，也不要因为文件名有「模板」就当成待审交易稿。

| 用户要做什么 | 先读 |
|---|---|
| 「站在采购方看这份合同有哪些坑」：只审一份具体合同 | [单份合同审查](branches/single-contract.md) |
| 「帮我看 A 和 B 改了哪些条款」：同一合同的原版和修订版 | [版本对比](branches/version-diff.md) |
| 「这份框架模板能直接复用吗」「这份稿偏离公司模板哪里」 | [模板／模版审查](branches/template.md) |
| 「新补充协议会不会改掉主合同的付款条件」 | [补充协议审查](branches/supplement.md) |
| 「把主合同和历次补充协议串起来看最终生效版本」 | [多轮变更历史追踪](branches/amendment-history.md) |
| 「哪些合同快自动续约了」「帮我算取消通知截止日和预警」 | [自动续约与取消窗口追踪](branches/renewal-tracker.md)（配 `scripts/renewal_deadline_calc.py` 与[预警模板](templates/renewal-alert-report.md)） |
| 「对方要无限责任／超权限条款，该报谁批、上报说明怎么写」 | [合同红线上报与审批路由](branches/escalation-flagger.md)（配[上报说明模板](templates/escalation-memo.md)） |
| 「按股权收购协议定义做重大合同披露清单 3.X 和同意事项追踪」 | [重大合同披露清单与同意追踪](branches/material-contract-schedule.md)（配[双层清单模板](templates/material-contract-schedule.md)） |
| 「审一下 AI 供应商/大模型 API/AI SaaS 协议」「查训练数据权属、产出侵权、模型变更与算法备案条款」 | [AI 供应商合同专项审查](branches/vendor-ai-review.md)（配[AI 审查备忘录模板](templates/vendor-ai-review-memo.md)） |

上述四类运营与专项交易交付物成稿后，均须运行 `scripts/contract_ops_gate.py`（`--mode renewal|escalation|schedule|vendor-ai`）做确定性门禁校验。

相似任务以用户要的结论分流：同一合同的两版差异、偏离标准模板、补充约定与主合同的效力关系、多轮历次变更演变不是同一种审查。范围或成果不清楚时读[审查分流与交付](references/review-routing.md)，进入实质商务谈判或需设计 Must-have / Nice-to-have / Walk-away 让步底线与六维商业风险评估时读[商业交易谈判策略手册](references/commercial-negotiation-playbook.md)，只确认影响结果的事项。读文档、调用审查工具前确认文件角色、立场与会话读取授权；不得覆盖、签署或外发原件。

审员工手册或管理制度用 `law-compliance`；起草新合同或协议用 `law-drafting`；若涉及外国／港澳台准据法、英文／双语跨境协议或国际仲裁条款，转交或联合加载 `law-cross-border`。
