# 域外法域参考库索引

本目录按**法域或国际专题**隔离存放涉外参考清单、规则细则与从外部归档迁入的专业资料，避免不同法域规则混用。

## 目录组织约定

后续从 `references/` 迁入具体涉外技能时，按适用范围归入对应子目录（并在文首注明适用法域与来源归档）：

- 通用涉外查明与外发质控：
  - [域外法查明六步法与法源权威层级](foreign-law-research.md)
  - [域外成文法精读与合规义务拆解指南](statute-interpretation.md)
  - [涉外法律交付件红队对抗核验指南](legal-red-team-verification.md)
- `eu-gdpr/`：欧盟及英国数据保护、隐私声明、Cookie、DPIA 与数据泄露应急细则
  - [GDPR 数据泄露应急评估与通报指南](eu-gdpr/breach-response.md)
  - [泛欧 GDPR 隐私声明起草与合规核查指南](eu-gdpr/privacy-notice.md)
  - [欧盟与英国 Cookie 政策起草与合规核查指南](eu-gdpr/cookie-policy.md)
  - [GDPR 数据保护影响评估实务指南（DPIA）](eu-gdpr/dpia-assessment.md)
- `us-common-law/`：美国及普通法商事合同、隐私合规、取证（Deposition）、供应商核查与出口管制参考
  - [全球制裁与出口管制筛查指南](us-common-law/sanctions-screening.md)
  - [美国及多法域数据隐私合规实务指南（CCPA / CPRA / HIPAA）](us-common-law/us-global-privacy-compliance.md)
  - [涉外技术与商事合同谈判指引](us-common-law/tech-contract-negotiation.md)
  - [跨法域单向保密协议逐条审查指南](us-common-law/cross-border-nda-review.md)
  - [多合同批量矩阵提取与条款对比指南（Tabular Review）](us-common-law/tabular-contract-review.md)
  - [跨境供应商协议齐套与续约核查指南（Vendor Check）](us-common-law/vendor-agreement-audit.md)
  - [海外网站与 SaaS 服务条款起草指南（Terms of Service）](us-common-law/overseas-terms-of-service.md)
  - [普通法证言取证质询准备指南（Deposition）](us-common-law/deposition-question-builder.md)
- `outbound-investment/`：出海投融资、跨境并购与尽调数据室审计
  - [跨境投融资与并购尽调数据室审计指南](outbound-investment/ma-dataroom-audit.md)
- `hk-mo-tw/`：香港、澳门、台湾地区法域实务与跨境安排参考
- `other-jurisdictions/`：其他单一海外法域专项参考（如法国、西班牙、巴西、东南亚等）
- `international-ip/`：海外商标、PCT 与 FTO 专项检查清单
  - [海外商标布局与风险评估](international-ip/trademark-portfolio-strategy.md)
  - [海外商标续展与期限预警](international-ip/trademark-renewal-alert.md)
  - [海外商标申请监控与异议提醒](international-ip/trademark-opposition-alert.md)
  - [专利 FTO（自由实施）分析与侵权风险评估](international-ip/patent-fto-analysis.md)

通用国际商事合同参考目前继续复用 `../../law-contract/references/` 中已迁入的 [CUAD 41 类风险清单](../../law-contract/references/cuad-41-checklist.md)、[NDA 审查参考](../../law-contract/references/nda-review.md)与[SaaS-MSA 审查参考](../../law-contract/references/saas-msa-review.md)，不重复复制。

## 配套模板与确定性校验脚本

- **独立模板库**：见 [涉外模板库索引](../templates/README.md)（已收录 15 套双语 `.md` + `.docx` 交付模板）。
- **确定性校验与批量处理脚本**（防止 LLM 输出出现日期错算、占位符漏填、评分越界或误报未清洗）：
  - [海外商标期限计算与批量监控脚本](../scripts/overseas_trademark_deadlines.py)（9 国续展/宽展/宣誓/异议期限计算 + CSV 批量处理）
  - [GDPR 数据泄露 72 小时与风险分级计算脚本](../scripts/gdpr_breach_assessor.py)（T0 截止时间校验 + 33/34 条通报门槛判定）
  - [GDPR DPIA 强制触发与 Art. 36 阈值判定脚本](../scripts/dpia_threshold_checker.py)（Art. 35(3) 绝对触发 + WP 248 九项标准 + 残余风险 Art. 36 磋商判定）
  - [隐私声明与 Cookie 政策合规完整性校验脚本](../scripts/privacy_notice_checker.py)（Art. 13/14 必备要素、占位符漏填与结构漂移检查）
  - [制裁筛查变体生成与误报初筛脚本](../scripts/sanctions_variants.py)（Mode A/B 名称变体生成 + Stage 2.5 误报规则预检）
  - [Relativity Bates 提取与质询提纲校验脚本](../scripts/bates_index_validator.py)（PDF 右下角双号取小提取 + 提纲升序与三要素完整性校验）
  - [涉外交付件红队静态预扫脚本](../scripts/deliverable_redteam_audit.py)（未填占位符、绝对化措辞、裸 URL 与免责声明扫描）
  - [尽调数据室缺口扫描与就绪度评分脚本](../scripts/dataroom_readiness_scorer.py)（SAFE/Series A/M&A 100% 标准化权重评分与 Deal-Stopper 告警）
  - [多合同矩阵引注校验与导出脚本](../scripts/tabular_matrix_exporter.py)（校验每格页码与原文引注并导出 `.xlsx`/`.csv` 矩阵）
  - [供应商续约红线日与齐套缺口批量核查脚本](../scripts/vendor_renewal_tracker.py)（自动续约 Opt-out 截止日计算与 MSA/DPA 缺口告警）
