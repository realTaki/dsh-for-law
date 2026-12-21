# 涉外模板库索引

本目录存放涉外与双语交付模板（`.md` + `.docx` 双格式配齐，按 `import-skill.md` Plan B 由 `legal_docx.py` 同步合成并通过 OOXML 版式验收）。

## 已入库模板清单（15 套双格式）

| 模板名称 | Markdown 源稿 | Word 模板（Plan B 合成） | 适用法域 | 对应参考指南 |
| --- | --- | --- | --- | --- |
| GDPR 数据泄露应急响应套件 | [md](gdpr-breach-package.md) | [docx](gdpr-breach-package.docx) | EU / EEA / UK | [GDPR 数据泄露应急评估与通报指南](../references/eu-gdpr/breach-response.md) |
| GDPR 隐私声明起草模板 | [md](gdpr-privacy-notice-template.md) | [docx](gdpr-privacy-notice-template.docx) | EU / EEA / UK | [泛欧 GDPR 隐私声明起草与合规核查指南](../references/eu-gdpr/privacy-notice.md) |
| 欧盟与英国 Cookie 政策模板 | [md](eu-cookie-policy-template.md) | [docx](eu-cookie-policy-template.docx) | EU / EEA / UK | [欧盟与英国 Cookie 政策起草与合规核查指南](../references/eu-gdpr/cookie-policy.md) |
| GDPR DPIA 评估报告与事前磋商判定模板 | [md](gdpr-dpia-template.md) | [docx](gdpr-dpia-template.docx) | EU / EEA / UK | [GDPR 数据保护影响评估实务指南](../references/eu-gdpr/dpia-assessment.md) |
| 美欧多法域隐私合规差距与权利响应对照表 | [md](us-privacy-gap-matrix.md) | [docx](us-privacy-gap-matrix.docx) | US / EU / Global | [美国及多法域数据隐私合规实务指南](../references/us-common-law/us-global-privacy-compliance.md) |
| 技术合同谈判策略与条款对照表 | [md](tech-contract-negotiation-sheet.md) | [docx](tech-contract-negotiation-sheet.docx) | 跨法域 / 普通法 / 欧陆 | [涉外技术与商事合同谈判指引](../references/us-common-law/tech-contract-negotiation.md) |
| 跨法域单向 NDA 逐条审查台账模板 | [md](cross-border-nda-issue-log.md) | [docx](cross-border-nda-issue-log.docx) | 跨法域中立 | [跨法域单向保密协议逐条审查指南](../references/us-common-law/cross-border-nda-review.md) |
| 多合同批量矩阵提取定义与验收表 | [md](tabular-review-schema.md) | [docx](tabular-review-schema.docx) | 跨法域 / 并购合同 | [多合同批量矩阵提取与条款对比指南](../references/us-common-law/tabular-contract-review.md) |
| 跨境供应商协议状态与缺口核查报告 | [md](vendor-agreement-status-template.md) | [docx](vendor-agreement-status-template.docx) | 跨法域供应商管理 | [跨境供应商协议齐套与续约核查指南](../references/us-common-law/vendor-agreement-audit.md) |
| 海外网站与 SaaS 服务条款双语结构模板 | [md](overseas-tos-template.md) | [docx](overseas-tos-template.docx) | US / EU / UK / SG | [海外网站与 SaaS 服务条款起草指南](../references/us-common-law/overseas-terms-of-service.md) |
| 跨境投融资与并购尽调数据室清单与缺口报告 | [md](ma-dataroom-checklist.md) | [docx](ma-dataroom-checklist.docx) | US / 跨境投融资与并购 | [跨境投融资与并购尽调数据室审计指南](../references/outbound-investment/ma-dataroom-audit.md) |
| 跨境制裁与出口管制筛查报告模板 | [md](sanctions-screening-report-template.md) | [docx](sanctions-screening-report-template.docx) | US / EU / UK / UN / AU / CA | [全球制裁与出口管制筛查指南](../references/us-common-law/sanctions-screening.md) |
| 证言取证质询提纲模板（按 Doc ID 编排） | [md](deposition-outline-template.md) | [docx](deposition-outline-template.docx) | US / 普通法系 | [普通法证言取证质询准备指南](../references/us-common-law/deposition-question-builder.md) |
| 域外法条合规义务拆解与跨法域对照矩阵 | [md](statute-obligation-matrix.md) | [docx](statute-obligation-matrix.docx) | 跨法域 / 普通法 / 欧陆 | [域外成文法精读与合规义务拆解指南](../references/statute-interpretation.md) |
| 涉外法律交付件红队核验与放行报告模板 | [md](red-team-verification-report.md) | [docx](red-team-verification-report.docx) | 跨法域通用质控 | [涉外法律交付件红队对抗核验指南](../references/legal-red-team-verification.md) |

## 迁入规范

迁入新模板时：
1. 标明适用法域、语言（中文／英文／中英双语）及对应分支；
2. 同步配齐 `.md` + `.docx`（Plan A 官方原版优先，否则 Plan B 用 `legal_docx.py` 合成并验收）；
3. 在对应 `branches/*.md` 或 `references/*.md` 中用文档相对路径挂载链接；
4. 严禁在本目录或子目录内放置名为 `SKILL.md` 的文件。
