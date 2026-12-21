# 跨境合规、数据隐私与贸易管制

用于处理多法域数据隐私保护、跨境数据传输、出口管制与经济制裁、反商业贿赂及海外合规体系搭建。启动前先走[涉外前置门禁](../workflows/jurisdiction-gate.md)。

## 核心核查维度

1. **跨境数据与隐私保护**：
   - 区分**数据出境源地**（如中国《数据出境安全评估办法》、标准合同、认证及免予申报情形）与**境外接收／运营地**（如欧盟 GDPR、英国 UK GDPR、美国 CCPA／CPRA 等）。
   - 核查合法性基础、隐私政策与 Cookie 告知、数据处理协议（DPA／SCCs）、数据主体权利响应与数据泄露（Data Breach）法定时限通知义务。
2. **出口管制与经济制裁**：核查物项／技术／软件分类、受限实体清单筛查、再出口及长臂管辖连接点，以及合同中的制裁合规与退出条款。
3. **跨境反腐败与商业合规**：核查美国 FCPA、英国《反贿赂法》（UKBA）等域外反腐败规则与第三方代理／分销商尽调要点。
4. **跨境用工与海外分支合规**：区分当地强制性劳动法与国内总部制度，不把中国员工手册规则直接套用到海外雇员。

## 交付与边界

- 合规差距分析、隐私政策／Cookie 政策草稿、泄露应急清单与整改矩阵落本地文件后用 `present` 交付；对话区仅汇报高危红线、法定时限（如 GDPR 72 小时通报窗口）与优先动作。
- 未见业务数据流、技术日志或当地备案材料时标为「待核」，不宣称已完成合规认证。

## 已挂载专项指南（按需读取）

- [GDPR 数据泄露应急评估与通报指南（Art. 33 & 34）](../references/eu-gdpr/breach-response.md)：72 小时紧急窗口分流、11 项核心事实采集、ENISA 风险分级与监管／个人通报草稿。
- [泛欧 GDPR 隐私声明起草与合规核查指南（Art. 13 & 14）](../references/eu-gdpr/privacy-notice.md)：5 类隐私声明（网站／App、招聘、员工、B2B、B2C）、泛欧／英国本地要点与 AI Act 透明度核查。
- [欧盟与英国 Cookie 政策起草与合规核查指南](../references/eu-gdpr/cookie-policy.md)：GDPR + ePrivacy + CNIL 指南下的 Cookie 四类分级、横幅同意红线与起草核查表。
- [全球制裁与出口管制筛查指南](../references/us-common-law/sanctions-screening.md)：实体名称变体确认、十大官方源直连核验、误中审查门禁与法律影响分析框架。
- [GDPR 数据保护影响评估实务指南（DPIA / Art. 35 & 36）](../references/eu-gdpr/dpia-assessment.md)：Art. 35(3) 三类绝对强制触发、WP 248 九大高风险标准、跨法域黑名单叠加、AI 双阶段评估与 Art. 36 事前磋商判定（配套脚本 [dpia_threshold_checker.py](../scripts/dpia_threshold_checker.py)）。
- [美国及多法域数据隐私合规实务指南（CCPA / CPRA / HIPAA）](../references/us-common-law/us-global-privacy-compliance.md)：GDPR vs CCPA/CPRA vs HIPAA 横向基准、DSAR 权利响应时限、全链路联动删除、GPC 自动退出信号与 HIPAA BAA 强制前置红线。
- [海外营销、金融推广与隐私合规审查指南（8 大法域框架 · 208 条规则库）](../references/overseas-marketing-compliance.md)：覆盖 FTC Claims/Endorsements/Dark Patterns、HIPAA、GDPR、SEC Rule 482/Marketing、CCPA、COPPA、CAN-SPAM 共 10 份 Apache-2.0 JSON 规则库与 6 大审查模式（配套脚本 [overseas_compliance_rules.py](../scripts/overseas_compliance_rules.py) 及[审查报告模板](../templates/overseas-marketing-compliance-review.md) / [Word](../templates/overseas-marketing-compliance-review.docx)）。
- [域外成文法精读与合规义务拆解指南](../references/statute-interpretation.md)：制定法/条例位阶、十大逻辑算子词、普通法解释准则及披露/运营/技术/UI 四类义务拆分。
