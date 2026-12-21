---
name: law-consultation
description: 初步法律咨询与深度咨询报告：拆解争点、核验依据、比较可选方案，给出证据清单、风险和下一步；婚姻家事按专项办理。
---

# 法律咨询

用于规则解释、权利义务判断和争议应对等法律咨询，有无具体案情或附件均可。按主要交付分流：逐条审查用 `law-contract` 或 `law-compliance`；起草文书、拟送审或对外的法律意见书用 `law-drafting`，咨询分析可作底稿。单纯找法条或类案用 `law-research`；涉及外国／港澳台法、国际商事仲裁、出海合规或海外知产等涉外事务转 `law-cross-border`；只整理记录、算费用等单点事务用 `law-workbench-tasks`。

## 受理与分流

- 先提取用户的目标、立场、法域、关键时间点、进展和现有材料。不得把使用中文当作法域的确认。复杂任务用 `todo_write` 记录争点、法源、计算与成稿的进度；简单咨询不用走长流程。
- 只追问会改变结论且无法合理分支的问题。程序已经启动或期限、财产处置迫近，先提醒应核实的紧急事项。缺材料仍能推进时先给条件式意见，最后列最关键的 1–3 个问题。分别标记「用户陈述／所阅材料支持／测算假设／待核」；不自行补事实。用户要求全程本地时，先确认当前模型和材料处理链可本地运行；离线检索不等于模型离线。
- 有材料时，只读用户同意在当前会话处理的内容，先记文件名称、版本、用途和实际已阅范围；多份材料分别定位证据及冲突。附件缺失、扫描不清或解析不全时，明确未覆盖部分，只以可核内容作条件式判断；不把材料解析或摘要当成法律分析，不将材料交给外部检索或处理服务。
- 专项咨询按场景加载对应分支与工具：
  - 涉中国大陆婚姻、离婚、夫妻财产／债务、抚养：读[婚姻家事分支](branches/family.md)；
  - 涉用人单位单方解除、协商解除、裁员或补偿金核算：读[劳动解除与裁员风险评估分支](branches/labor-termination.md)（配[报告模板](templates/labor-termination-report.md)、`scripts/labor_severance_calc.py` 与 `scripts/consultation_gate.py`）；
  - 收到对方催款函、违约通知、侵权警告或诉前律师函：读[收到催告函／律师函初筛分流分支](branches/demand-received.md)（配[分流备忘录模板](templates/demand-received-memo.md)与 `scripts/consultation_gate.py`）；
  - 需发出、定期刷新、解除或盘点企业内部诉讼证据保全通知（衔接《民诉法》第 81 条）：读[证据保全通知与组合管理分支](branches/legal-hold.md)（配[保全通知与状态模板](templates/legal-hold-notice.md)与 `scripts/legal_hold_tracker.py`）；
  - 已收到起诉状／仲裁申请书需制定应诉方案与证据作战映射：读[诉讼应诉与证据映射分支](branches/litigation-response.md)（配[案由要件指南](references/litigation-elements.md)、[证据质证指引](references/evidence-guide.md)、[应诉方案模板](templates/litigation-response-plan.md)与 `scripts/consultation_gate.py`）；
  - 疑难复杂民商事案件需全盘七步建模、内参级证据矩阵与 Bad Facts 压力测试：读[复杂诉讼七步分析法分支](branches/litigation-seven-step.md)（配[战略矩阵模板](templates/litigation-strategy-matrix.md) / [Word](templates/litigation-strategy-matrix.docx) 与 `scripts/evidence_matrix_validator.py`，可直出 `litigation-viz` 可视化 JSON）；
  - 涉中国大陆刑事案件分析、证据三性与排非、无罪/罪轻/量刑辩护及缓刑评估：读[中国刑事辩护实务分支](branches/criminal-defense.md)（配[辩护词/意见书模板](templates/criminal-defense-opinion.md) / [Word](templates/criminal-defense-opinion.docx) 与 `scripts/criminal_sentencing_check.py`）；
  - 咨询出具前须执行[Logic Doctor 五维自检、中国法时效速查与异常容错协议](references/logic-doctor-and-limitations.md)，涉及具体起算日期或当事人身份证/年龄核对时调用 `scripts/limitation_period_calc.py`；
  - 涉及诉讼费、保全费或房产净值，读[金额测算指引](../tasks/calculation-and-deadlines/amounts.md)；要从已有转写稿或记录做纪要、事件时间线或行动清单，读[文本记录整理](../tasks/intake-and-analysis/transcript-notes.md)；只有录音时请提供可读文字，本技能不转写。

## 争点、研究与复核

1. **争点拆解**：先回答用户最关心的问题；每个重要争点整理「请求或目标 → 构成要件与例外 → 两方事实和举证 → 待核依据 → 结论分支」。不要把所有风险压成一个概率。
2. **按争点查规则**：中国大陆加载 `law-research`。已知法规和条号，用 `law_lookup` 的 `keyword`（公开法规全称）和 `articles`（条号整数数组）定位；未知规则按脱敏的公开法律概念搜索。其他法域只使用该法域可查证法源，不套用中国大陆法规工具。重点核对法源效力、关键时点、过渡条款、程序和相反依据。条号未定位不等于没有该条；缓存和随包文本不冒充实时核验。
3. **按需找类案**：在裁量较大、实务存在分歧或用户明确要求时，中国大陆走 `law-research` 的案例检索流程，其他法域按当地裁判来源和效力规则核对。优先已获授权的来源或法院公开原文；比较关键事实、证据、审级和裁判时点，有相反案例时也纳入。没有可核案例就写明范围与原因，不用摘要或文章冒充裁判。文章只用于补实务背景，不能代替法条或原裁判。不得将原始案情、客户材料、可识别信息发给检索服务；离线要求覆盖所有在线检索。
4. **出具前核对**：每项关键规则和引用对应到实际取得的出处；分别查原文、时点和支持范围。核对事实不越界、数字不重复计入、金额口径与规则一致。工具失败照实说明，不编造条文、案号、费用、法院惯例或调用记录。

## 交付

- 单一争点：直接结论、简要依据、决定性缺口与下一步即可。
- 补充事实后，指出哪些条件、法源适用或费用口径改变了；保留能复用的来源编号，只复核受影响的结论，不复述全部报告。
- 多争点或用户要求深度报告：读取[咨询意见模板](templates/consultation-report.md)，按「主结论 → 各争点 → 选择和行动」成稿。正文用 `[法1]`、`[案1]` 等短标识对应末尾出处；可用实际核到的公开链接，不将待核依据混进可核引文。默认复核并用 `present` 交付 Markdown 报告（指定 Word 等格式时按相应流程）；聊天只留主结论、会改变决定的条件、紧急风险与下一步，不重复全文。注明是基于当前材料的初步分析，不代替执业律师复核，不自动外发。
