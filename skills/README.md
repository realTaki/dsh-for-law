# 技能列表

法律工作台随套件注册 **12 个技能**：产品清单 10 项，另有婚姻家事专项和共用法律检索技能。

| 产品清单 | 技能入口 |
|---|---|
| 数据源 | [`law-data-sources`](<law-data-sources/SKILL.md>) |
| 法律咨询功能 | [`law-consultation`](<law-consultation/SKILL.md>) |
| 类案检索分析 | [`law-similar-case-analysis`](<law-similar-case-analysis/SKILL.md>) |
| 合同对比审查 | [`law-contract-version-review`](<law-contract-version-review/SKILL.md>)（试用） |
| 合同审查 | [`law-contract-review`](<law-contract-review/SKILL.md>) |
| 模版审查 | [`law-template-review`](<law-template-review/SKILL.md>) |
| 补充协议审查 | [`law-supplemental-agreement-review`](<law-supplemental-agreement-review/SKILL.md>) |
| 制度审查 | [`law-policy-review`](<law-policy-review/SKILL.md>) |
| 法律服务意见书 | [`law-legal-opinion`](<law-legal-opinion/SKILL.md>) |
| 文书起草 | [`cn-document-drafting`](<cn-document-drafting/SKILL.md>) |

婚姻家事专项 [`law-family-consultation`](<law-family-consultation/SKILL.md>) 由法律咨询按需加载；咨询主技能另带[报告模板](<law-consultation/templates/consultation-report.md>)和[金额测算指引](<law-consultation/references/amounts.md>)。

共用的 [`law-research`](<law-research/SKILL.md>) 提供法条检索、案例检索、类案比对和事实核验等流程；子流程和参考资料不另计。数据源技能负责选源、接入指引和状态核验，不自动启用商业库。

## AlphaLaw 工作流的对应入口

以下只归纳能用现有材料和工具完成的步骤。不安装或调用 Alpha CLI，不把 Alpha 的数据库、云任务、资料权限或成果物格式算作本套件能力。

| 参考来源 | 归入现有技能的内容 |
|---|---|
| `alphadata` | [法律检索](<law-research/SKILL.md>)与[类案分析](<law-similar-case-analysis/SKILL.md>)：按任务深度选检索策略，先找候选，再回读原文并标明覆盖。 |
| `alphacompany` | [法律检索](<law-research/SKILL.md>)：先核定企业主体，再分开核实登记、涉诉和其他风险。 |
| `alphaforeign` | [法律检索](<law-research/SKILL.md>)：先确定法域和时间，再按法源层级核对原文、译文和跨法域差异。 |
| `alphabox` | [办案资料检索](<law-data-sources/references/document-sources.md>)：按库和路径找文件，区分目录、候选与正文，核对版本后引用。 |
| `alphakb` | [办案资料检索](<law-data-sources/references/document-sources.md>)：限缩空间与文件夹，区分命中片段和原文，使用本次核对的来源。 |
| `alphagpt` | [咨询](<law-consultation/SKILL.md>)、[合同审查](<law-contract-review/SKILL.md>)及[起草](<cn-document-drafting/SKILL.md>)等：材料核对、审查类型与成果物选择、转写稿整理、普通／要素式文书分流。 |
| `alpha-classic-cli` | [律所记录核对](<law-data-sources/references/firm-records.md>)：区分个人、项目和全所口径，核对状态、权限及分页；没有系统时只整理材料或起草待提交事项。 |

## 尚未注册的目录占位

`law-intake`、`law-issue-spotting`、`law-case-timeline`、`law-deadline-calculation`、`law-legal-writing`、`law-document-review`、`law-client-interview`、`law-case-summary`、`law-quality-check`。
