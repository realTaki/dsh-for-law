# 涉外模板库索引

本目录存放涉外与双语交付模板（如双语合同审查矩阵、涉外法律意见书框架、跨境尽调数据室清单、GDPR 隐私声明与数据泄露响应表等）。

## 已入库模板清单

| 模板文件 | 适用法域 | 语言 | 对应参考指南 |
| --- | --- | --- | --- |
| [GDPR 数据泄露应急响应套件](gdpr-breach-package.md) | EU / EEA / UK | 中英双语 | [GDPR 数据泄露应急评估与通报指南](../references/eu-gdpr/breach-response.md) |
| [GDPR 隐私声明起草模板](gdpr-privacy-notice-template.md) | EU / EEA / UK | 中英双语 | [泛欧 GDPR 隐私声明起草与合规核查指南](../references/eu-gdpr/privacy-notice.md) |
| [欧盟与英国 Cookie 政策模板](eu-cookie-policy-template.md) | EU / EEA / UK | 中英双语 | [欧盟与英国 Cookie 政策起草与合规核查指南](../references/eu-gdpr/cookie-policy.md) |
| [技术合同谈判策略与条款对照表](tech-contract-negotiation-sheet.md) | 跨法域 / 普通法 / 欧陆 | 中英双语 | [涉外技术与商事合同谈判指引](../references/us-common-law/tech-contract-negotiation.md) |
| [跨境制裁与出口管制筛查报告模板](sanctions-screening-report-template.md) | US / EU / UK / UN / AU / CA | 中英双语 | [全球制裁与出口管制筛查指南](../references/us-common-law/sanctions-screening.md) |
| [GDPR DPIA 评估报告与事前磋商判定模板](gdpr-dpia-template.md) | EU / EEA / UK | 中英双语 | [GDPR 数据保护影响评估实务指南](../references/eu-gdpr/dpia-assessment.md) |
| [证言取证质询提纲模板（按 Doc ID 编排）](deposition-outline-template.md) | US / 普通法系 | 中英双语 | [普通法证言取证质询准备指南](../references/us-common-law/deposition-question-builder.md) |
| [跨法域单向 NDA 逐条审查台账模板](cross-border-nda-issue-log.md) | 跨法域中立 | 中英双语 | [跨法域单向保密协议逐条审查指南](../references/us-common-law/cross-border-nda-review.md) |
| [域外法条合规义务拆解与跨法域对照矩阵](statute-obligation-matrix.md) | 跨法域 / 普通法 / 欧陆 | 中英双语 | [域外成文法精读与合规义务拆解指南](../references/statute-interpretation.md) |
| [涉外法律交付件红队核验与放行报告模板](red-team-verification-report.md) | 跨法域通用质控 | 中英双语 | [涉外法律交付件红队对抗核验指南](../references/legal-red-team-verification.md) |

## 迁入规范

迁入新模板时：
1. 标明适用法域、语言（中文／英文／中英双语）及对应分支；
2. 在对应 `branches/*.md` 或 `references/*.md` 中用文档相对路径挂载链接；
3. 严禁在本目录或子目录内放置名为 `SKILL.md` 的文件。
