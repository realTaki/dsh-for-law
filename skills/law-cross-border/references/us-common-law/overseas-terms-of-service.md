# 海外网站与 SaaS 服务条款起草指南（Overseas Terms of Service）

> 适用场景：中国企业出海运营 SaaS、跨境电商、内容社区或交易平台时，起草或审阅面向境外用户的英文/双语服务条款（Terms of Service / Terms & Conditions / User Agreement），与 [GDPR 隐私声明](../eu-gdpr/privacy-notice.md)、[Cookie 政策](../eu-gdpr/cookie-policy.md) 构成出海官网法务三件套。  
> 配套交付模板：[海外网站与 SaaS 服务条款双语结构模板](../../templates/overseas-tos-template.md)

---

## 一、起草前四维定位（Initial Scoping）

1. **产品与商业模式**：SaaS 订阅（B2B/PLG）、跨境电商（实物退换与关税）、UGC 内容社区（DMCA/平台免责）、双边交易平台（Marketplace 资金托管与居间定位）。
2. **用户群体（决定强制法红线）**：
   - **纯 B2B**：合同自由度高，允许设定较低责任上限（如 12 个月费用）、强制仲裁与单方修改机制；
   - **含 B2C 消费者**：**极高踩坑区**！欧盟《消费者权益指令》（CRD）与《不公平合同条款指令》（UCTD）、英国《消费者权益法 2015》均规定：**不得通过标准条款剥夺消费者法定撤回权（14 天冷静期）、法定质量瑕疵救济或消费者本国法院管辖权**；即使写了强制仲裁或宽泛免责，面向欧盟/英国消费者也大概率无效，必须加入 `Mandatory Consumer Law Carve-out`。
3. **适用法域与争议解决**：明确准据法（如特拉华/纽约/加州法、英格兰与威尔士法、新加坡法）及争议解决方式（法院诉讼 vs 仲裁；美国 B2C 需审慎评估仲裁条款与集体诉讼放弃条款 Class Action Waiver 的可执行性及大规模仲裁费风险）。
4. **合规联动与网页配置**：与 Privacy Policy、Cookie Policy、DPA（B2B SaaS）及 Acceptable Use Policy（AUP）形成交叉引用；法务页面通常设置 `noindex` + `canonical` 避免旧版本被搜索引擎误索引。

---

## 二、十大必备核心条款与实务避坑点

| 序号 | 英文标准节名 | 核心内容与高频踩坑点 |
| --- | --- | --- |
| **1** | **Acceptance of Terms（缔约与生效）** | **Clickwrap（强制勾选同意）远优于 Browsewrap（仅页脚挂链接）**！美国与欧盟法院普遍否定静默浏览即同意的 Browsewrap 效力；注册页与结账页必须保留带时间戳与版本号的勾选日志。 |
| **2** | **Description of Services（服务范围与变更）** | 明确提供范围、测试版功能（Beta Features `AS-IS` 免责）及服务迭代/下线通知机制。 |
| **3** | **Accounts & Acceptable Use（账号安全与可接受使用）** | 明确年龄门槛（如 18 岁或法定成年年龄）、账号凭证保管义务、禁止逆向工程/爬虫/违规内容及 AI 输出使用限制（如适用）。 |
| **4** | **Intellectual Property & User Content（知识产权与用户内容）** | 严格隔离平台既有 IP 与用户数据；如允许用户上传内容，须获取全球免版税的必要运营许可（仅限于提供与改进服务所需范围，避免过度索权引发用户抵制）；面向美国市场需设 **DMCA 版权通知与移除机制（Copyright Agent）**。 |
| **5** | **Fees, Billing & Auto-Renewal（计费、税费与自动续费）** | 清晰披露计费周期、不含税声明（Exclusive of Taxes / VAT）、退款规则；**自动续费（Auto-Renewal）须遵守美国加州 ARL、纽约州及欧盟消费者法**：结账页显著披露、留存单独明示同意、续费前发提醒邮件、并提供与订阅同等便捷的在线一键取消入口（Click-to-Cancel）。 |
| **6** | **Disclaimers of Warranties（免责声明）** | 普通法系（尤其是美国 UCC）要求 `AS IS`、`AS AVAILABLE` 及排除适销性（`MERCHANTABILITY`）、特定用途适用性（`FITNESS FOR A PARTICULAR PURPOSE`）的条款**必须显著呈现（传统上使用全大写 ALL CAPS 或加粗）**，否则可能被认定不显著而无效。 |
| **7** | **Limitation of Liability（责任限制）** | 双向/单向排除间接与衍生损失 + 设定总责任上限（典型为过去 12 个月已付费用或固定金额如 USD \$100，取高者）；**必须附带法定例外**（故意不当行为、欺诈、因过失致人身伤亡及适用消费者法不可排除之责任）。 |
| **8** | **Indemnification（赔偿义务）** | 明确用户因违规使用、侵权上传或违反条款致平台遭第三方索赔时的赔偿义务（B2C 场景须适度克制，避免构成不公平格式条款）。 |
| **9** | **Suspension & Termination（暂停与终止）** | 明确违约停权、无责终止（提前通知期）以及终止后的数据导出窗口（如 30 天）与存续条款（IP、保密、免责、责任上限、争议解决）。 |
| **10** | **Governing Law, Modifications & Contact（准据法、条款变更与联络）** | 重大变更须提前合理期限（如 15–30 天）通过邮件或站内弹窗通知，切忌“随时单方修改立即生效”；附完整公司法定全称、注册地址与法务联系邮箱。 |

---

## 三、前端落地部署检查清单（Placement & Evidence）

- **全站页脚（Footer）**：每个页面底部均固定展示可点击链接，并标明最新 `Last Updated` 日期与版本号；
- **注册与结账节点（Signup & Checkout）**：配置未默认勾选的复选框（`I agree to the Terms of Service and acknowledge the Privacy Policy`），服务端持久化保存 `user_id + tos_version + timestamp + ip_address`；
- **版本归档**：每次更新条款后保留历史版本归档，以便日后涉诉时向法院举证用户注册当时适用的确切文本。

---

## 四、标准交付模板

起草对外发布稿时，直接使用 [海外网站与 SaaS 服务条款双语结构模板](../../templates/overseas-tos-template.md)（内含可直接适配的英文标准核心条款骨架与中文起草注释），发布前务必交由目标市场执业律师定稿。
