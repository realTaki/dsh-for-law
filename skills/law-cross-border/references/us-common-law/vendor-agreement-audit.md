# 跨境供应商协议齐套与续约核查指南（Vendor Agreement Audit）

> 适用场景：境外供应商准入（Onboarding）、年度续约（Renewal）、并购前供应商关系盘点或争议前底稿梳理，用于汇总已签协议状态、识别缺失必备附件（MSA / DPA / SOW / SLA / 保险凭证）、预警自动续约红线日及排查已过期合同的存续义务。  
> 免责提示：本指南辅助法务流程梳理与风险预警，不构成正式法律意见；最终协议效力须对照已签署原件由合资格律师确认。  
> 配套交付模板：[跨境供应商协议状态与缺口核查报告模板](../../templates/vendor-agreement-status-template.md)  
> 配套批量监控脚本：[供应商续约红线日与齐套缺口批量核查脚本](../../scripts/vendor_renewal_tracker.py)

---

## 一、五步标准化核查流程

### Step 1：精准锁定供应商实体与集团范围
- 区分**法定全称（Full Legal Name）**、**商号/品牌名（Trade Name）**与**缩写**（如 `Alphabet Inc.` vs `Google`、`Amazon Web Services, Inc.` vs `AWS`）；
- **集团穿透确认**：若供应商存在多国关联主体（如美国母公司 + 爱尔兰/新加坡签约主体），必须向业务方确认本次仅查单一签约主体还是覆盖整个集团。

### Step 2：多源底稿交叉检索（按优先级）
在可用档案库中按顺序排查，并**强制记录已查来源与未查盲区**：
1. **合同台账 / CLM 系统**：现行有效协议、近 3 年过期协议、谈判中/待签稿、全部修正案（Amendments）与补充附录（Addenda）；
2. **采购 / CRM 记录**：供应商状态、合作类型、对方合同/法务对接人信息；
3. **邮件往来（近 6 个月）**：含 NDA/合同附件的邮件、续约通知、涨价通知或争议函件；
4. **网盘 / 文档库（Drive / SharePoint / Box）**：双签扫描件（Fully Executed Copies）、Redline 留痕及安全尽调材料；
5. **内部沟通记录（近 3 个月）**：合同审批请求、法务答疑与履约投诉。

> **防盲区铁律**：若某一数据源无法访问或未接入（如无 CLM 或未检索邮件），必须在报告首页明确列出 `Sources Checked` 与 `Sources Unavailable`，绝不把“未查到”等同于“不存在”。

### Step 3：逐份协议 7 要素建档
对检索到的每份协议统一记录：
- **协议类型**：`NDA` / `MSA` / `SOW` / `DPA` / `SCCs` / `BAA` / `SLA` / `Order Form` / `License`
- **状态**：`Active` / `Expired` / `In Negotiation` / `Pending Signature`
- **生效日（Effective Date）**与**到期日（Expiration Date）**
- **自动续约机制（Auto-Renewal）**：是否自动续约、续约周期（如 12 个月）及**提前书面反对通知期（Opt-out Notice Period，如提前 30/60/90 天）**
- **核心商业与法律条款**：责任上限（Liability Cap）、准据法、解约权、涨价上限
- **修正案清单**：关联的 Amendment / Order Form 编号及归档路径

### Step 4：六大必备协议齐套缺口分析（Gap Analysis）
逐项比对覆盖状态（`CHECK` / `MISSING` / `EXPIRED`）：
1. **NDA（保密协议）**
2. **MSA（主服务协议）**
3. **DPA（数据处理协议）** — *硬红线：只要存在 MSA 且供应商接触个人数据，缺失 DPA 属于高危合规缺口；涉美医疗数据还须核查 BAA*
4. **SOW / Order Form（工作说明书 / 采购订单）**
5. **SLA（服务等级协议）**
6. **Insurance Certificate（商业保险凭证：Cyber / Tech E&O / GL）**

### Step 5：三类高频踩坑预警（必检）
1. **自动续约“静默锁死”陷阱**：到期前 90 天内必须标红预警；真正致命的不是“到期日”，而是 **`到期日 − 提前通知天数`（Opt-out Cutoff Date）**——一旦错过该日，即使距离到期还有 2 个月也已被迫锁定下一年度费用。
2. **已过期合同的存续义务（Surviving Obligations）**：切勿以为合同写着 `Expired` 就一了百了，务必核查保密义务（通常存续 3–5 年）、IP 侵权赔偿、审计权与数据删除证明是否仍在存续期内。
3. **单方签字伪生效**：扫描件仅有我方签字而无对方回签（Missing Countersignature），在台账中必须标为 `Pending Signature` 而非 `Active`。

---

## 二、确定性批量监控脚本用法

当需要一次性盘点 10–500 家境外供应商台账时，用配套脚本读取 CSV，自动计算每份协议的**自动续约通知红线日**、标记 90 天内到期预警、并自动排查“有 MSA 且涉个人数据但缺 DPA”等齐套缺口：

```bash
python3 skills/law-cross-border/scripts/vendor_renewal_tracker.py \
  --input vendors.csv --today 2026-12-20 --warn-days 90 --format markdown
```

---

## 三、标准交付模板

单家供应商深度核查结果按 [跨境供应商协议状态与缺口核查报告模板](../../templates/vendor-agreement-status-template.md) 输出并归档。
