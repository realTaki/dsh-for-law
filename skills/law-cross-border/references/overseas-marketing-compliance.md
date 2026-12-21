# 海外营销、金融推广与隐私合规审查指南（8 大法域框架 · 208 条规则库）

- **开源溯源与许可**：本指南及配套规则库 `overseas-compliance-rules/`（10 份 JSON 规则文件 + `instructions.md`）无损迁移自 Apache-2.0 开源项目 `QCME-AI/agentic-compliance-rules`（`qcme / compliance-officer`）。
- **前置门禁**：处理具体出海业务、广告投放、营销邮件或隐私政策前，须先走[涉外前置门禁](../workflows/jurisdiction-gate.md)，明确受众法域（US / EU / UK / CA）、行业属性（普通消费品、医疗健康、金融投顾、面向儿童）及内容载体（网页、落地页、社媒/KOL 帖文、邮件、隐私政策）。
- **配套交付模板与确定性脚本**：
  - 审查报告模板：[海外营销与隐私合规审查报告模板](../templates/overseas-marketing-compliance-review.md) / [Word 模板](../templates/overseas-marketing-compliance-review.docx)
  - 规则预检与查询脚本：`../scripts/overseas_compliance_rules.py`（支持 `summary` / `list` / `explain` / `prescan`）
  - 原始完整操作说明与 10 份结构化规则文件：[instructions.md](overseas-compliance-rules/instructions.md)

## 一、8 大合规框架与 208 条规则总览

| 规则文件 | 合规框架 | 规则数 | 核心监管对象与典型高危雷区 |
| --- | --- | ---: | --- |
| [rules-ftc-claims.json](overseas-compliance-rules/rules-ftc-claims.json) | FTC Advertising & Marketing Claims | 49 | 虚假或无证据支撑的功效/健康/环保/降价/「Made in USA」宣称、缺乏可靠科学依据（competent and reliable scientific evidence） |
| [rules-ftc-endorsements.json](overseas-compliance-rules/rules-ftc-endorsements.json) | FTC Endorsement Guides（16 CFR Part 255） | 33 | KOL/网红/员工/联盟营销未清晰显著披露利益关系（material connection）、刷评/删差评/隐藏负面评价、非典型效果未披露典型结果 |
| [rules-ftc-dark-patterns.json](overseas-compliance-rules/rules-ftc-dark-patterns.json) | FTC Dark Patterns & ROSCA | 13 | 暗黑模式、隐藏订阅与自动续费（Negative Option / Click-to-Cancel 阻碍）、虚假稀缺/倒计时、默认勾选加购、滴灌式隐性收费（drip pricing） |
| [rules-hipaa.json](overseas-compliance-rules/rules-hipaa.json) | HIPAA Privacy & Security Rules | 17 | 未经患者书面授权在营销/案例/社媒中披露受保护健康信息（PHI）、18 类标识符脱敏不全、未签 BAA 向第三方营销工具传输健康数据 |
| [rules-gdpr.json](overseas-compliance-rules/rules-gdpr.json) | EU GDPR | 25 | 缺少合法性基础、捆绑同意/默认勾选、Cookie 墙与拒收不对称、隐私声明漏项（Art. 13/14）、跨境传输机制缺失、数据主体权利响应障碍 |
| [rules-sec-482.json](overseas-compliance-rules/rules-sec-482.json) | SEC Rule 482（投资公司广告） | 15 | 基金/ETF 广告业绩展示不合规、遗漏标准化收益率与费率提示、缺少招募说明书（prospectus）获取声明与风险警示 |
| [rules-sec-marketing.json](overseas-compliance-rules/rules-sec-marketing.json) | SEC Marketing Rule（IA Rule 206(4)-1） | 18 | 注册投资顾问（RIA）客户证言/背书未披露报酬与利益冲突、净值与毛值业绩未对等呈现、假设业绩（hypothetical performance）滥用、摘樱桃式（cherry-picking）展示 |
| [rules-ccpa.json](overseas-compliance-rules/rules-ccpa.json) | California CCPA / CPRA | 12 | 缺少「Do Not Sell or Share My Personal Information」及限制敏感信息使用入口、未响应 GPC 信号、财务激励条款未说明数据估值方法、隐私政策未按年更新 |
| [rules-coppa.json](overseas-compliance-rules/rules-coppa.json) | US COPPA（13 岁以下儿童隐私） | 12 | 未取得可验证的父母同意（VPC）即收集儿童个人信息、行为定向广告追踪、诱导儿童提供超额信息以换取游戏/抽奖资格、缺少儿童专属直接通知 |
| [rules-can-spam.json](overseas-compliance-rules/rules-can-spam.json) | US CAN-SPAM Act | 14 | 商业邮件缺少有效实体邮寄地址、退订机制缺失或超 10 个工作日未生效、误导性发件人头信息（Header）或欺骗性主题行、未标识广告性质 |

## 二、6 大工作模式与路由门禁（完整保留 `instructions.md` 规则）

1. **模式 1：Review content（审查营销/广告/网页/社媒内容）**
   - 先识别适用框架：通用美国消费营销 → `ftc-claims` + `ftc-endorsements` + `ftc-dark-patterns`；涉及健康/医疗/PHI → 加挂 `hipaa`；面向欧盟用户 → 加挂 `gdpr`；面向加州消费者 → 加挂 `ccpa`；面向 13 岁以下儿童或混合受众 → 加挂 `coppa`；金融基金/投顾推广 → 加挂 `sec-482` / `sec-marketing`。
   - **先跑确定性脚本预检，再做语义复核**：先运行 `overseas_compliance_rules.py prescan` 捕获 `hybrid` 与 `keyword` 规则的正则/关键词命中；再逐条核对同框架下的 `ai-only` 规则，避免漏检无固定关键词的隐性违规（如暗示性疗效、未披露典型结果、语境误导）。
   - **关键防误报规则（`structural` 标签跳过）**：当仅审查纯文本内容（无完整 HTML 页面、结账流程、弹窗交互或全站架构）时，默认**跳过** `metadata.tags` 包含 `structural` 的规则（例如页面级交互按钮位置、退订流程后端实现），并在审查报告「范围与限制」中显式说明这些结构性项需结合线上界面/系统实测复核。
2. **模式 2：Check email（审查商业营销邮件）**
   - 默认加载 `can-spam` + 适用内容框架（`ftc-claims` / `ftc-endorsements` / `gdpr` / `sec-*`）。
   - 核查 7 项邮件硬指标：发件人头部真实性、主题行非误导性、广告标识、有效实体邮寄地址、清晰显著的一键退订链接、退订 10 个工作日内生效承诺、第三方代发责任归属。
3. **模式 3：Check privacy policy（审查隐私政策）**
   - 默认加载 `gdpr` + `ccpa`（如涉医疗加 `hipaa`，涉儿童加 `coppa`），并可联动本分支已挂载的[泛欧 GDPR 隐私声明指南](eu-gdpr/privacy-notice.md)与[美国隐私合规指南](us-common-law/us-global-privacy-compliance.md)。
   - 逐项比对收集类别、使用目的、合法性基础、第三方共享/出售、跨境传输、保留期限、用户权利行权通道及儿童/敏感信息专项披露。
4. **模式 4：Explain rule（精讲单条规则）**
   - 调用 `overseas_compliance_rules.py explain --id <RULE_ID>` 直接读取 JSON 原文，输出规则 ID、严重级别、核心摘要、监管逻辑（`rationale`）、整改建议（`remediation.guidance`）以及原始法条引用与官方链接（`source.citation`、`source.source_url`），**禁止脱离规则原文编造法条或处罚先例**。
5. **模式 5：List rules（按框架/严重级别/标签检索规则清单）**
   - 调用 `overseas_compliance_rules.py list --framework <fw> [--severity critical|warning|info] [--tag <tag>]`，按表格呈现规则编号、级别、检测类型与标题。
6. **模式 6：Draft disclosures（起草合规披露与免责声明）**
   - 基于命中的具体规则 `remediation.guidance`，直接起草可直接落地的披露文案（如 FTC KOL 利益关系披露、非典型效果免责、SEC 业绩风险提示、CAN-SPAM 邮件页脚、CCPA 退出提示），确保语言清晰显著（clear and conspicuous），不藏匿在折叠区、超链接深处或低对比度小字中。

## 三、每条违规发现的强制输出要素（无损要求）

对每条确认的违规或风险发现，必须同时给出：
1. **规则编号与严重级别**：`id` + `severity`（`critical` 阻断上线 / `warning` 建议修改 / `info` 最佳实务提醒）。
2. **原文定位与摘录**：标明触发的原文句子或页面元素（不笼统泛评）。
3. **法源依据与官方链接**：逐字引用对应 JSON 中的 `source.citation` 与 `source.source_url`。
4. **可执行改写方案**：结合 `remediation.guidance` 给出「原表述 → 建议改写稿」，而非仅给抽象原则。
5. **语义复核与结构性项说明**：单列本次由人工/模型语义复核覆盖的 `ai-only` 规则，以及因缺少完整网页/后台流程而暂未核验的 `structural` 规则。

## 四、确定性脚本用法速查

```bash
# 1. 查看 10 份规则库汇总统计（确认 208 条规则完整加载）
python3 skills/law-cross-border/scripts/overseas_compliance_rules.py summary

# 2. 按框架或严重级别列出规则
python3 skills/law-cross-border/scripts/overseas_compliance_rules.py list --framework ftc-endorsements --severity critical

# 3. 查询单条规则的完整法源、监管逻辑与整改建议
python3 skills/law-cross-border/scripts/overseas_compliance_rules.py explain --id FTC-CLAIM-CLINICAL

# 4. 对待审文案文件或目录执行确定性预检（默认跳过 structural 标签规则）
python3 skills/law-cross-border/scripts/overseas_compliance_rules.py prescan --input draft_ad.md --frameworks ftc-claims,ftc-endorsements,can-spam
```
