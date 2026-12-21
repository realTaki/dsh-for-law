# 法律工作台技能

法律工作台随套件注册 **七个技能**。在会话中直接说明要做的事，助手按任务加载入口，再按需读取分支、工作流、模板或参考资料。后者不单独注册。

| 注册入口 | 任务和资源 |
|---|---|
| [`law-consultation`](<law-consultation/SKILL.md>) | 法律咨询、争点与方案比较；按需读取[婚姻家事分支](<law-consultation/branches/family.md>)、[劳动解除与裁员评估](<law-consultation/branches/labor-termination.md>)、[收到催告函／律师函分流](<law-consultation/branches/demand-received.md>)、[证据保全通知与组合管理](<law-consultation/branches/legal-hold.md>)、[诉讼应诉与证据映射](<law-consultation/branches/litigation-response.md>)、[复杂诉讼七步分析法](<law-consultation/branches/litigation-seven-step.md>)、[中国刑事辩护实务](<law-consultation/branches/criminal-defense.md>)（配[案由要件指南](<law-consultation/references/litigation-elements.md>)、[证据质证指引](<law-consultation/references/evidence-guide.md>)、[Logic Doctor 五维自检与时效速查](<law-consultation/references/logic-doctor-and-limitations.md>)、7 套模板与 6 个确定性计算／追踪／门禁脚本）及[咨询报告模板](<law-consultation/templates/consultation-report.md>)。 |
| [`law-contract`](<law-contract/SKILL.md>) | [单份合同审查](<law-contract/branches/single-contract.md>)、[版本对比](<law-contract/branches/version-diff.md>)、[模板审查](<law-contract/branches/template.md>)、[补充协议审查](<law-contract/branches/supplement.md>)、[多轮变更历史追踪](<law-contract/branches/amendment-history.md>)、[自动续约与取消窗口追踪](<law-contract/branches/renewal-tracker.md>)、[合同红线上报与审批路由](<law-contract/branches/escalation-flagger.md>)、[重大合同披露清单与同意追踪](<law-contract/branches/material-contract-schedule.md>)、[AI 供应商合同专项审查](<law-contract/branches/vendor-ai-review.md>)（附 4 套交付模板与 2 个确定性计算／门禁脚本）；另有[审查分流与交付](<law-contract/references/review-routing.md>)、[商业交易谈判策略手册](<law-contract/references/commercial-negotiation-playbook.md>)、[采购检查清单](<law-contract/references/procurement-checklist.md>)、[NDA](<law-contract/references/nda-review.md>)、[SaaS-MSA](<law-contract/references/saas-msa-review.md>)、[供应商协议](<law-contract/references/vendor-agreement-review.md>)、[建工合同](<law-contract/references/construction-contract-review.md>)、[CUAD 41 类风险清单](<law-contract/references/cuad-41-checklist.md>)及[中国合同法核心参考](<law-contract/references/contract-law-core.md>)。 |
| [`law-drafting`](<law-drafting/SKILL.md>) | [文书起草](<law-drafting/branches/document-drafting.md>)按[目录](<law-drafting/CATALOG.md>)选择普通或要素式文书，再跟读具体文书资料或[通用流程](<law-drafting/workflow/COMMON.md>)；[正式法律意见书](<law-drafting/branches/legal-opinion.md>)另走意见书分支，按需用[结构模板](<law-drafting/templates/opinion-structure.md>)。 |
| [`law-compliance`](<law-compliance/SKILL.md>) | [企业制度／员工手册审查](<law-compliance/branches/workplace-policy.md>)（含[用工制度检查清单](<law-compliance/references/workplace-policy.md>)）、[境内数据合规与 PIA](<law-compliance/branches/data-privacy-pia.md>)、[个人信息主体权利请求（DSAR）响应](<law-compliance/branches/dsar-response.md>)、[广告与营销文案审查](<law-compliance/branches/marketing-ad-review.md>)、[新规差异分析与整改](<law-compliance/branches/regulatory-gap.md>)、[新旧制度逐条差异](<law-compliance/branches/policy-delta-review.md>)、[食品安全与标签广告](<law-compliance/branches/food-safety.md>)、[基金会透明审计](<law-compliance/branches/foundation-transparency-audit.md>)、[企业外发法律护栏](<law-compliance/branches/outbound-legal-guardrails.md>)、[中国财税合规与税务争议](<law-compliance/branches/china-tax-compliance.md>)、[税务行政处罚裁量审查](<law-compliance/branches/tax-penalty-review.md>)（含 2026 版 66 事项离线引擎与 80 项单测）、[开源软件许可证合规审查](<law-compliance/branches/oss-license-review.md>)、[Web3 与数字资产合规](<law-compliance/branches/web3-digital-assets.md>)（配齐模板与 16 个确定性校验/核算脚本），不按合同分流。 |
| [`law-research`](<law-research/SKILL.md>) | 法条、案例、[类案检索与比对](<law-research/workflows/similar-case-search-compare.md>)、[专利挖掘与五维价值评估](<law-research/branches/patent-discovery-valuation.md>)（含 4 份代码/概念挖掘与现有技术验证参考、`patent_valuation_calc.py` 与双格式报告模板）；按需读[数据源分支](<law-research/branches/data-sources.md>)、[接入手册](<law-research/references/data-sources.md>)、[本地离线中国法条库参考架构](<law-research/references/local-offline-law-db.md>)、[办案资料检索](<law-research/references/document-sources.md>)和[律所记录核对](<law-research/references/firm-records.md>)。商业库默认不接入。 |
| [`law-cross-border`](<law-cross-border/SKILL.md>) | 涉外、跨境、港澳台及海外法域独立板块：先走[涉外前置门禁](<law-cross-border/workflows/jurisdiction-gate.md>)，按需读取[涉外合同](<law-cross-border/branches/cross-border-contract.md>)（科技合同谈判、跨法域单向 NDA、多合同批量矩阵提取、供应商齐套与续约核查、海外 ToS）、[涉外争议与国际仲裁](<law-cross-border/branches/dispute-arbitration.md>)（Relativity 证言质询与 Bates 校验、美国传票实务）、[跨境合规与数据隐私](<law-cross-border/branches/compliance-privacy.md>)（EU GDPR 泄露/隐私声明/Cookie/DPIA 四件套、美国 CCPA/HIPAA、十大权威源制裁筛查、海外营销 208 条规则库、域外法条精读）、[海外知识产权](<law-cross-border/branches/ip-overseas.md>)（海外商标布局/9 国续展与异议监控、专利 FTO）和[企业出海与跨境投融资](<law-cross-border/branches/outbound-investment.md>)（投融资/并购尽调数据室审计），配套[域外法查明](<law-cross-border/references/foreign-law-research.md>)、[红队对抗核验](<law-cross-border/references/legal-red-team-verification.md>)、15 套中英双格式 `.md`/`.docx` 模板与 10+ 确定性脚本。 |
| [`law-workbench-tasks`](<law-workbench-tasks/SKILL.md>) | 共用的[金额测算](<tasks/calculation-and-deadlines/amounts.md>)、[转写稿和记录整理](<tasks/intake-and-analysis/transcript-notes.md>)、[接案材料整理](<tasks/intake-and-analysis/matter-intake.md>)（配 `pdf_triage_scan.py` PDF 四分类预检）、[多文档表格化审阅](<tasks/intake-and-analysis/tabular-review.md>)、[交易交割检查表与关键路径追踪](<tasks/intake-and-analysis/closing-checklist.md>)（配 `closing_tracker.py`）、[尽调底稿全量入账与八栏证据矩阵](<tasks/intake-and-analysis/diligence-evidence-matrix.md>)、[尽调资料室搭建与缺口审计](<tasks/intake-and-analysis/due-diligence-dataroom.md>)（配 `dataroom_auditor.py` 与双格式报告模板）、[中国律师法律服务方案与报价底稿](<tasks/writing-and-output/legal-service-proposal.md>)（配 `fee_budget_calc.py`）、[业务与客户版摘要](<tasks/writing-and-output/stakeholder-summary.md>)、[中文文稿去 AI 味润色](<tasks/writing-and-output/de-ai-polish.md>)、[单文件 HTML 法律报告](<tasks/writing-and-output/html-report.md>)、[诉讼可视化（时间轴/关系图/证据矩阵/争点对照）](<tasks/writing-and-output/litigation-viz.md>)、[电子证据长截图切分与分页 PDF](<tasks/writing-and-output/long-image-evidence-pdf.md>)（配 `slice_and_pdf.py` 与双格式证据目录模板）、[法律版式 Word 导出与模板填充](<tasks/writing-and-output/legal-docx.md>)、[外部技能导入与适配](<tasks/skill-management/import-skill.md>)、[法律事实与引用核验](<tasks/verification/legal-fact-checker.md>)。 |

运行时 `resourceBase` 指向随包的 `skills/` 根目录，入口资源可按相对该目录的路径定位。Markdown 链接按源文件所在目录解析，例如[目录](<law-drafting/CATALOG.md>)到具体文书仍用 `documents/…`，不相对于工作目录或 `skills/` 根。普通／要素式文书资源保持原目录内的相对布局，见[文书资源维护约定](<law-drafting/RESOURCE-LAYOUT.md>)。共用任务资料从各入口按需读取，不是独立技能。

## 旧斜杠命令迁移与试用

下列旧命令不再由套件注册，也没有同名兼容别名；`/law-consultation` 和 `/law-research` 仍是入口。迁移不改业务工具名和约束。验证时，用 `law` profile 的「法律工作台」分别新开会话，只发送第三列的自然语言，不提示技能名、斜杠命令或路径。检查助手是否加载第二列的入口、按需读到对应分支，并在处理指定材料前确认权限；不要把看到命令名或助手口头称已加载当成通过。

| 不再注册的旧命令 | 预期入口 → 分支／资源 | 自然语言试用 |
|---|---|---|
| `/law-family-consultation` | `law-consultation` → [婚姻家事](<law-consultation/branches/family.md>) | 「婚后双方父母都出资买房，离婚时我想保住房子。按中国大陆法律比较补偿、还贷和证据。」 |
| `/law-contract-review` | `law-contract` → [单份合同](<law-contract/branches/single-contract.md>) | 「我方是供应商，请审查《采购合同》，重点看验收、开票和回款。」 |
| `/law-contract-version-review` | `law-contract` → [版本对比](<law-contract/branches/version-diff.md>) | 「比较同一份采购合同的原版和修订版，告诉我付款、验收和违约条款改了什么。」 |
| `/law-template-review` | `law-contract` → [模板审查](<law-contract/branches/template.md>) | 「这份采购合同要给不同项目反复套用，请检查可填字段、互斥选项和容易漏掉的附件。」 |
| `/law-supplemental-agreement-review` | `law-contract` → [补充协议](<law-contract/branches/supplement.md>) | 「把这份补充协议和主合同一起看，标出改了哪些付款义务，冲突时哪个条款优先。」 |
| `/law-policy-review` | `law-compliance` → [制度审查](<law-compliance/branches/workplace-policy.md>) | 「审查适用于上海员工的员工手册，重点看考勤、扣薪、奖惩和公示程序。」 |
| `/cn-document-drafting` | `law-drafting` → [文书起草](<law-drafting/branches/document-drafting.md>) → [目录](<law-drafting/CATALOG.md>) → [软著指南](<law-drafting/documents/ordinary/ip-registration/software-copyright/GUIDE.md>) | 「帮我准备软件著作权登记材料，先列出源程序和说明书要准备什么，暂不扫描项目或生成文件。」 |
| `/law-legal-opinion` | `law-drafting` → [正式法律意见书](<law-drafting/branches/legal-opinion.md>) | 「给委托人出一份非诉法律意见书草稿，列明依据、材料限制、结论和保留事项。」 |
| `/law-similar-case-analysis` | `law-research` → [类案比对](<law-research/workflows/similar-case-search-compare.md>) | 「查中国大陆同类采购合同的验收争议判决，对照裁判要点、关键事实和结果；只引用能回读的原文。」 |
| `/law-data-sources` | `law-research` → [数据源](<law-research/branches/data-sources.md>) | 「我想用元典查裁判文书、用企查查核实企业登记，怎么确认当前会话有没有接入及授权？」 |

补测具体要素式文书：「起草一份要素式劳动争议纠纷起诉状，先告诉我还需要哪些材料。」预期命中文书目录中的对应条目；未收录指南／模板时走通用流程，不冒称随包提供官方表式。再用「估算离婚立案和财产保全费用」「把现有庭审转写稿整理成时间线」「核对这份法律文稿的事实和法条引用」分别验证共用任务能被自然语言找到。`law_court_fees` 仅用于中国大陆离婚案件受理费及可选保全申请费，没有专用法律期限计算器；核对时限须先确定起算事实、适用规则和日期口径。转写稿整理不听录音、不转写音频，只处理已有可读文字；DSH 输入区的语音输入是单独的口述消息功能，不是处理证据录音的业务工具。

## AlphaLaw 工作流的对应入口

以下只归纳能用现有材料和工具完成的步骤。不安装或调用 Alpha CLI，不把 Alpha 的数据库、云任务、资料权限或成果物格式算作本套件能力。

| 参考来源 | 归入现有技能的内容 |
|---|---|
| `alphadata` | [法律检索](<law-research/SKILL.md>)与[类案分析](<law-research/workflows/similar-case-search-compare.md>)：按任务深度选检索策略，先找候选，再回读原文并标明覆盖。 |
| `alphacompany` | [法律检索](<law-research/SKILL.md>)：先核定企业主体，再分开核实登记、涉诉和其他风险。 |
| `alphaforeign` | [法律检索](<law-research/SKILL.md>)：先确定法域和时间，再按法源层级核对原文、译文和跨法域差异。 |
| `alphabox` | [办案资料检索](<law-research/references/document-sources.md>)：按库和路径找文件，区分目录、候选与正文，核对版本后引用。 |
| `alphakb` | [办案资料检索](<law-research/references/document-sources.md>)：限缩空间与文件夹，区分命中片段和原文，使用本次核对的来源。 |
| `alphagpt` | [咨询](<law-consultation/SKILL.md>)、[合同](<law-contract/SKILL.md>)、[起草](<law-drafting/SKILL.md>)及[工作台任务](<law-workbench-tasks/SKILL.md>)等：材料核对、审查类型与成果物选择、转写稿整理、普通／要素式文书分流。 |
| `alpha-classic-cli` | [律所记录核对](<law-research/references/firm-records.md>)：区分个人、项目和全所口径，核对状态、权限及分页；没有系统时只整理材料或起草待提交事项。 |
