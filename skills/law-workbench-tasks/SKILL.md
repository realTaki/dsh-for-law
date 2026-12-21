---
name: law-workbench-tasks
description: 单点办案事务：把已有转写稿或记录整理成纪要、时间线、行动项；梳理接案材料与缺件清单；多文档表格化批量审阅；输出面向业务方或客户的通俗摘要；中文法律文稿去 AI 味润色；导入并适配外部技能到本法律工作台；测算大陆离婚诉讼费、保全费或房屋净值；回核文稿事实、法条、案例和引文。
---

# 单点办案事务

没有更明确的主流程、且用户只要下列事务时，用本入口。主流程如果已直接链接到同一指引，不必再加载本入口。只读匹配项，不扫描整棵目录。

| 用户怎么说 | 只读这项 | 不要误判为 |
|---|---|---|
| 「把笔录／转写稿整理成时间线」「把会谈记录提炼成纪要、行动项」 | [文本记录整理](../tasks/intake-and-analysis/transcript-notes.md) | 录音转写、完整庭审笔录或已认定事实 |
| 「把这堆咨询材料整理成接案摘要」「列出还缺什么证据和问题」 | [接案材料整理](../tasks/intake-and-analysis/matter-intake.md) | 正式法律意见结论、正式利冲核查或受理决定 |
| 「批量审这几份合同并抽字段做表」「做个一行一文件的审查矩阵」 | [多文档表格化审阅](../tasks/intake-and-analysis/tabular-review.md) | 替代人工通读原件或自动批量改稿 |
| 「做一份交易交割检查表」「看哪些交割先决条件在阻碍交割」 | [交易交割检查表与关键路径追踪](../tasks/intake-and-analysis/closing-checklist.md)（配 `closing_tracker.py` 与[状态模板](../tasks/intake-and-analysis/closing-checklist-refs/closing-status-report.md)） | 代替出具“已可交割”正式认证或起草交割文件 |
| 「把股权尽调底稿全量入账并做八栏证据矩阵」「排查尽调矛盾断点」 | [尽调底稿全量入账与八栏证据矩阵](../tasks/intake-and-analysis/diligence-evidence-matrix.md)（配[矩阵模板](../tasks/intake-and-analysis/diligence-evidence-matrix-refs/diligence-matrix-template.md)） | 单份合同摘要（走 `law-contract`）或未经复核的对外尽调报告 |
| 「搭建融资或并购尽调资料室」「做资料室缺口审计与就绪度评分」 | [尽调资料室搭建与缺口审计](../tasks/intake-and-analysis/due-diligence-dataroom.md)（配 `dataroom_auditor.py` 与[缺口审计报告模板](../tasks/intake-and-analysis/due-diligence-dataroom-refs/dd-readiness-gap-report.md)） | 替代注册会计师审计报告或就单个红旗条款出具正式法律意见 |
| 「起草一份中国法律服务方案和报价底稿」「复算律师费与付款节点」 | [中国律师法律服务方案与报价底稿](../tasks/writing-and-output/legal-service-proposal.md)（配 `fee_budget_calc.py` 与[双层模板](../tasks/writing-and-output/legal-service-proposal-refs/proposal-template.md)） | 商业采购价款审查、未核查直接推荐风险代理或擅自对外报价 |
| 「把这份法务意见翻译给老板／采购／客户看」「写两百字大白话结论」 | [业务与客户版摘要](../tasks/writing-and-output/stakeholder-summary.md) | 完整法律备忘录或对外无脱敏披露 |
| 「这篇法律文稿太像 AI 写的，帮我去去 AI 味」 | [中文文稿去 AI 味润色](../tasks/writing-and-output/de-ai-polish.md) | 重写文章结构、修改法条或编造事实 |
| 「把这份法律报告做成单文件 HTML／可交互网页版」 | [单文件 HTML 法律报告](../tasks/writing-and-output/html-report.md) | 未点名 HTML 时的默认交付格式，或通用营销网站 |
| 「画案件时间轴」「做诉讼可视化／法律关系图／证据矩阵／争点对照」 | [诉讼可视化（五视图单文件 HTML）](../tasks/writing-and-output/litigation-viz.md) | 替代正式法律意见或捏造无证据事实 |
| 「把微信聊天记录长截图或网页长图切成中国诉讼证据分页 PDF」「批量把长截图排成 A4 证据 PDF」 | [电子证据长截图切分与分页 PDF](../tasks/writing-and-output/long-image-evidence-pdf.md)（配 `slice_and_pdf.py` 双引擎批处理与[证据目录模板](../tasks/writing-and-output/long-image-evidence-pdf/templates/electronic-evidence-index.md)） | 篡改原图、替代手机/公证原始载体 |
| 「把这份法律文稿转成规范 Word」「按 Word 模板填出正式文书」 | [法律版式 Word 导出与模板填充](../tasks/writing-and-output/legal-docx.md) | 合同审查修订批注（走 `law-contract`）或手改 Word XML |
| 「帮我导入／安装这个外部技能」「把这个技能包适配进法律工作台」 | [外部技能导入与适配](../tasks/skill-management/import-skill.md) | 直接解压塞进根目录、擅自压缩细节或未确认删除原包 |
| 「帮我估离婚诉讼费／保全费」「算房产净值」 | [金额测算](../tasks/calculation-and-deadlines/amounts.md) | 法院核定金额、其他案由费用或期限计算 |
| 「查查这篇文稿引用对不对」「批扫文稿里的法条」「核对案情事实」 | [法律事实与引用核验](../tasks/verification/legal-fact-checker.md) | 单纯找法条／案例、只凭摘要认定已核验 |

短摘要、只读润色诊断、金额测算直接在对话交付；完整纪要、时间线、接案表、批量矩阵、修订稿和长核验记录按实际格式写成文件，复核后用 `present` 交付。对话留主要发现和最急的缺项，不重复明细。

没有列入的事务不是已实现的能力。比如单问法定期限的适用规则时，用 `law-research` 核验法域、程序、起算事件和依据；本入口没有独立期限计算器，不猜截止日。多个成果按各自边界组合，授权、缺件或会改变结果的歧义未解决时先说明。
