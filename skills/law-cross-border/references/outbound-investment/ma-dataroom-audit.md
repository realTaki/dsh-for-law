# 跨境投融资与并购尽调数据室审计指南（Due Diligence Data Room）

> 适用场景：海外融资（SAFE / Pre-Seed / Priced Round / Series A–B）及跨境并购（Sell-Side 卖方筹备 / Buy-Side 买方核查）中的数据室目录搭建、缺口审计、交易阻断项（Deal-Stoppers）排查与就绪度量化评分。  
> 适用边界：不适用于上市公司 SEC 公开申报、税务申报代理、账务记账或智能合约代码审计；发现重大法律红旗须立即升级目标准据法执业律师处理。  
> 配套交付模板：[跨境投融资与并购尽调数据室清单与缺口报告模板](../../templates/ma-dataroom-checklist.md)  
> 配套评分脚本：[尽调数据室缺口扫描与就绪度评分脚本](../../scripts/dataroom_readiness_scorer.py)

---

## 一、国际机构投资人与并购标准九大目录（Standard Folder Taxonomy）

```text
/DataRoom
├── 01_Corporate              # 注册证书(COI及历次修正)、公司章程(Bylaws/Operating Agreement)、近3年董事会决议、股权架构图、子公司及外州经营资格(Foreign Qualifications)
├── 02_Financial              # 近3年审计/审阅财报、近12个月月度管理账目、36个月财务模型(Base/Bear/Bull)、近3年联邦及州税表、AR/AP账龄表、6-12个月银行对账单
├── 03_Cap_Table              # 完全稀释股权表(Fully Diluted Cap Table)、期权计划(ISO/NSO)、个人授予汇总、全部未转股SAFE/可转债、IRA/ROFR协议、最新409A估值(<12个月)
├── 04_Contracts_Commercial   # 前十大营收客户合同、核心供应商依赖协议、战略合作/经销协议、现行LOI/MOU
├── 05_Intellectual_Property  # 专利申请与授权、商标与版权登记、商业秘密制度、全员及创始人的IP转让协议(IP Assignments)、开源软件政策与License清单(SBOM)
├── 06_HR_People              # 员工花名册(姓名/职位/入职日/薪资/股权)、高管Offer与雇佣协议(含NDA/竞业)、独立承包商(1099)清单与协议、福利计划、PEO/薪酬外包协议、人员架构图
├── 07_Legal_Compliance       # 诉讼与仲裁史(未决/已和解/潜在威胁)、行业监管牌照、隐私政策与ToS、GDPR/CCPA合规文档、核心供应商DPA、商业保险(D&O/E&O/Cyber/GL)
├── 08_Technical              # 系统架构图、技术栈清单、安全审计与渗透测试报告(SOC 2 / Pen Test)、历史可用性(SLA/Uptime)、灾备计划(DRP)、数据隐私技术架构
└── 09_Business_Overview      # 投资人版Pitch Deck、一页纸执行摘要、产品路线图、标杆客户推荐名单、市场与竞品研究
```

---

## 二、按交易阶段差异化必备清单（Round-Specific Checklists）

### 1. SAFE / Pre-Seed 轮（轻量尽调）
- Certificate of Incorporation（注册证书）
- Current Cap Table（含全部已签 SAFE）
- 财务模型或 Pitch Deck 财务页 + 近 3 个月银行流水
- 拟签署的 SAFE 范本
- **全体创始人 IP Assignment（知识产权转让协议）**

### 2. Series A（完整机构尽调）
覆盖上述九大目录，并重点核验：
- 近 1 年（优选 2 年）**审计财报** + 近 12 个月月度管理账目
- **409A 估值报告（有效期 < 12 个月）**
- 历次重大董事会会议纪要（Board Minutes）
- 完全稀释 Cap Table（含期权池）+ 全部未转股 SAFE / 可转债（须核对双方**双向签署 Countersigned**）
- 前十大客户合同 + **全体创始人、核心员工与早期外包商的 IP Assignment** + 高管雇佣协议

### 3. M&A Sell-Side（并购卖方全量尽调）
在 Series A 基础上必须补齐：
- 近 3 年联邦及州完整税表 + 近 3–5 年历史财报
- 全部重大合同（客户、供应商、合作方）及**控制权变更条款（Change-of-Control Provisions）专项排查**
- 近 5 年诉讼/争议记录（含已和解案件）
- 不动产租赁协议、环境合规文件（如适用）、员工福利计划（如 401k / 医保）
- 商业保险保单及保额明细、政府采购或强监管合同

---

## 三、数据室就绪度量化评分模型（0–100 分）

> 实务校准：原始社区表格 8 项权重相加为 110%，落盘脚本已做标准化校准（总权重 100%），避免出现满分超过 100 分的算术漂移：

| 目录类别 | 标准化权重 | 核心满分判据 |
| --- | ---: | --- |
| **01 Corporate** | 10% | 注册文件、修正案、章程、董事会决议与外州资质齐全且已签 |
| **02 Financial** | 20% | 3 年财报 + 月度实绩 + 财务模型 + 税表 + 银行流水 |
| **03 Cap Table** | 20% | 完全稀释股权表 + 全部已双向签署的 SAFE/期权文件 + 有效期内 409A |
| **04 Commercial** | 15% | 前十大客户合同 + 核心供应商依赖协议齐套 |
| **05 IP** | 15% | 全员/创始人/外包商 IP Assignment + 专利商标清单 + 开源清单 |
| **06 HR / People** | 5% | 员工花名册 + 高管协议 + 承包商协议 + 福利文档 |
| **07 Legal** | 10% | 诉讼披露 + 监管牌照 + 隐私/DPA + D&O/Cyber 保单 |
| **08 Technical** | 5% | 系统架构 + 安全渗透/SOC 2 报告 + SLA 历史 |

- **90–100 分**：`Investor-Ready`（可开放访问）
- **75–89 分**：`1–2 Weeks Gap Closure`（补齐缺口后开放）
- **50–74 分**：`2–4 Weeks Work`（存在显著缺口，切勿仓促放行）
- **< 50 分**：`Not Ready`（基础法律与财务文档严重缺失，须先搭建底座）

可用确定性脚本直接扫描本地尽调目录或 JSON 清单，自动输出缺口项与加权得分：

```bash
# 扫描本地 DataRoom 文件夹并按 Series A 标准评分
python3 skills/law-cross-border/scripts/dataroom_readiness_scorer.py \
  --dir ./DataRoom --round series_a --format markdown

# 或读取人工盘点 JSON 生成缺口报告
python3 skills/law-cross-border/scripts/dataroom_readiness_scorer.py \
  --input ./dataroom_manifest.json --round ma --format json
```

---

## 四、十大交易阻断级法律红旗（Deal-Stoppers，须立即升级律师）

审计过程中一旦发现以下任意一项，**不得自行淡化或跳过**，必须立即在报告首页标红并升级执业律师处理：

1. **缺失联合创始人或早期外包商的 IP Assignment**（第一号交易杀手，直接危及公司核心资产权属）；
2. **未披露的未决或潜在威胁诉讼/仲裁**；
3. **核心客户合同含控制权变更条款（Change-of-Control）或禁止转让条款（Anti-Assignment）**（并购交割可能因此卡死）；
4. **政府采购合同含严格禁止转让或国家安全审查限制**；
5. **核心商业产品中混入强传染性开源协议（Copyleft / GPL / AGPL）**且未做隔离；
6. **期权行权价低于 409A 公允价值**（美国 IRS 409A 严厉税罚雷区）；
7. **SAFE 或可转债含棘轮反稀释条款（Full-Ratchet Anti-Dilution）**；
8. **在不承认竞业限制的法域（如美国加州）签署了不可执行的竞业条款**；
9. **发生过数据泄露历史但未依法披露或整改**；
10. **核心监管牌照过期或必备合规认证（如 SOC 2 / ISO 27001）失效**。

---

## 五、紧迫时间线分诊与开放前 QA 门禁

### 紧急 2 周冲刺分诊（48 小时优先项）
1. **前 48 小时止损**：锁定全体创始人/早期外包商补签 IP Assignment → 核查 Cap Table 与 SAFE 双向签字 → 联系 CPA 启动年度审阅/审计财报。
2. **第 1 周并行收集**：前十大客户 MSA/SOW、COI 及修正案、重大董事会纪要、D&O 保险单。
3. **第 2 周搭建与 QA**：编制主索引（Data Room Index）、为关键合同撰写 3 行摘要（文件性质 / 核心条款 / 红旗提示）、按角色分权限开放。

### 平台选型参考
- **Google Drive**：早期 SAFE 轮快速搭建；
- **Carta Data Room**：Series A+ 且已使用 Carta 管理股权表时首选；
- **DocSend**：适合追踪投资人阅览时长与页面热度；
- **Caplinked / Intralinks / Box / SharePoint**：中大型并购首选（支持水印、NDA 门禁与企业 IT 合规）。

### 开放访问前 5 项必检 QA
- [ ] 文件命名规范统一（清除 `final_FINAL_v3.pdf` 类脏命名）；
- [ ] 员工薪酬、SSN 等个人隐私信息已按子文件夹分级设权，避免全员可见；
- [ ] 银行对账单等高度敏感文件仅对尽调核心成员开放；
- [ ] 主索引文件（Data Room Index）与目录内实存文件 100% 一致；
- [ ] 敏感文件已按需加盖动态水印。

---

## 六、标准交付模板

按 [跨境投融资与并购尽调数据室清单与缺口报告模板](../../templates/ma-dataroom-checklist.md) 输出主索引、缺口优先级表与 3 行核心文件摘要。
