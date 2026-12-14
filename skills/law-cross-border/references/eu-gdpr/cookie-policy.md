> 适用法域：欧盟／欧洲经济区（GDPR + ePrivacy 指令 2002/58/EC + 法国 CNIL 2020 指南与推荐意见）及英国（UK GDPR + PECR）。
> 编撰说明：参照 `references/alphalaw-skills/workspace/skills/cookie_policy_malik_taiar` 完整实务深度独立重写为本套件自有中文指南，保留 CNIL 执法判例、7 大常见踩坑、6 个月/13 个月期限口径、模板优先铁律与同业基准对比步骤，并接入确定性校验脚本。
> 配套资产：
> - 标准填空模板与合规横幅文案：[欧盟与英国 Cookie 政策标准填空模板](../../templates/eu-cookie-policy-template.md)
> - 确定性合规与 13 个月红线校验脚本：`../../scripts/privacy_notice_checker.py`（加 `--mode cookie`）
> 工作台交付原则：对话区只报 Cookie 分类红线、同意机制缺陷与优先整改项；完整 Cookie 政策草稿、扫描清单与横幅文案落本地文件并复核后用 `present` 交付。

# 欧盟与英国 Cookie 政策起草与合规核查实务指南

## 一、Cookie 与终端追踪技术四类分级

> 注意：ePrivacy 规则不限于传统浏览器 Cookie，同样约束 **LocalStorage、SessionStorage、设备指纹（Fingerprinting）、追踪像素（Pixels）与移动端 SDK 标识符**。

| 类别 | 典型用途 | 是否须事前同意（Opt-in） | 典型示例 |
|---|---|---|---|
| **1. 严格必要（Strictly Necessary）** | 核心运行、身份认证、安全防伪及保存用户 Cookie 偏好本身 | **豁免同意**（仍须透明告知） | 会话 Cookie、购物车、CSRF 安全令牌、语言偏好、CMP 偏好记录 Cookie |
| **2. 功能／偏好（Functionality）** | 在线客服、嵌入式视频播放器、界面个性化 | **通常须事前同意** | Intercom / Crisp 客服、第三方视频播放器、界面偏好 |
| **3. 统计／分析（Analytics）** | 访问量统计、性能与转化分析 | **原则上须事前同意**（仅满足 CNIL 严格匿名聚合豁免的第一方配置可例外） | Google Analytics、Matomo、AT Internet |
| **4. 营销／广告与社交媒体** | 跨站追踪、再营销、广告归因与社交分享插件 | **必须事前明示同意** | Google Ads、Meta Pixel、LinkedIn Insight Tag、Criteo、YouTube 嵌入、社交分享按钮 |

## 二、CNIL 典型高额处罚案例与 7 大踩坑清单

欧盟监管（尤其法国 CNIL）在 Cookie 执法中罚额极高，常见踩坑几乎全部集中在「先写入」与「拒绝不平等」：

| 参考处罚案例 | 罚款金额 | 违规核心原因 |
|---|---:|---|
| Google（CNIL） | €1.5 亿 | 拒绝 Cookie 所需步骤显著多于接受 |
| Facebook / Meta（CNIL） | €6,000 万 | 第一层横幅未提供清晰可见的「全部拒绝」按钮 |
| Microsoft（CNIL） | €6,000 万 | 未经事前同意即写入广告追踪 Cookie |
| Amazon（CNIL） | €3,500 万 | 访问网站即在用户点击同意前写入非必要 Cookie |

**7 大高频踩坑与整改对策**：
1. **点击同意前已写入 Cookie** → 前端必须由 CMP 门控，未点击同意前严格阻断非必要脚本加载。
2. **隐藏「拒绝」按钮或视觉诱导（Dark Patterns）** → 第一层弹窗「全部拒绝」必须与「全部接受」同层级、同显著度，不得用高对比度亮色诱导「接受」配极浅灰「设置」。
3. **默示同意／默认勾选** → 继续浏览、向下滚动页面不构成同意；所有非必要类别复选框默认必须为关闭状态。
4. **严格 Cookie 墙（Cookie Wall）** → 不得无替代方案地以「不接受全部 Cookie 就禁止访问」强迫同意。
5. **留存期超标（> 13 个月）** → CNIL 推荐将用户**同意／拒绝选择记录保存 6 个月**（拒绝选择也须记住，避免每次访问弹窗骚扰），各类分析／广告 Cookie 有效期**不得超过 13 个月**（豁免第一方统计原始数据留存上限 25 个月）。
6. **清单空洞或不完整** → 严禁只写「我们可能使用第三方 Cookie」；必须列明每个 Cookie 的**名称、提供方、类别、具体用途、有效期**。
7. **缺少随时撤回入口** → 网站页脚须提供常驻「Cookie 设置」入口，确保撤回同意与给予同意同等便捷。

## 三、起草与审查五步法（模板优先铁律）

1. **步骤 1：锁定模板（不从零重写）**：优先询问客户是否有内部已审定 Cookie 政策模板；有则忠实保留其结构与法律措辞仅替换变量，无则直接基于[欧盟与英国 Cookie 政策标准填空模板](../../templates/eu-cookie-policy-template.md)填空。
2. **步骤 2：信息采集与站点核实**：收集网站 URL、CMP 方案（OneTrust / Cookiebot / Didomi / Axeptio / Borlabs / 无）、四类 Cookie 清单与第三方集成；若网站公开可访问且用户授权，可通过独立浏览器检查实际横幅按钮、CMP 与已写入 Cookie。
3. **步骤 3：形成初稿并跑确定性校验脚本**：
   ```bash
   python3 skills/law-cross-border/scripts/privacy_notice_checker.py <draft.md> --mode cookie
   ```
   脚本会自动核查 7 项必备模块、未填占位符，并自动告警任何超过 13 个月的 Cookie 有效期。
4. **步骤 4：同业基准对标（按需）**：如客户希望优化披露清晰度，可抽取 3–5 家同行业欧盟头部站点 Cookie 政策做结构对标，提出 2–3 条具体改进建议供客户决定是否采纳。
5. **步骤 5：终稿交付与技术联调提醒**：提醒技术团队用浏览器 DevTools 实测「未点击同意前零非必要 Cookie 写入」与「点击全部拒绝后不反复弹窗」，并在正式发布前由目标国数据保护律师／DPO 复核（同时衔接[泛欧 GDPR 隐私声明指南](privacy-notice.md)）。
