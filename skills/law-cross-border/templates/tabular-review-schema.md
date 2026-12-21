# 多合同批量矩阵提取定义与验收表（Tabular Contract Review Schema）

> 适用场景：跨境并购尽调、大批量境外合同（PDF / DOCX）条款对比提取前的 Schema 锁定，以及运行 `tabular_matrix_exporter.py` 导出 `.xlsx`/`.csv` 矩阵后的质量验收。

## 一、批量审查任务参数

- **待审合同目录路径（Source Folder）**：`[待填]`
- **合同总数与格式分布**：共 `[N]` 份（PDF `[N]` 份 / DOCX `[N]` 份 / 扫描件需 OCR `[N]` 份）
- **目标输出文件（Output Matrix）**：`[review_matrix.xlsx 或 review_matrix.csv]`
- **批次并行策略**：每批 `[3–5]` 份合同，严禁跨合同混杂引注

---

## 二、待提取列定义表（Extraction Column Schema）

| 序号 | 列名（Column Name） | 提取口径与标准化格式（Extraction Rule） | 缺失默认表述 | 风险标红规则（Optional） |
| --- | --- | --- | --- | --- |
| 1 | `Parties` | 双方完整法定全称（Full Legal Names） | `Not found` | 签约主体非目标实体时标黄 |
| 2 | `Effective Date` | `YYYY-MM-DD` 统一格式 | `Not found` | 空白未填生效日标红 |
| 3 | `Term & Auto-Renewal` | 初始期限 + 是否自动续约 + 提前反对通知期（如 `3 yrs; Auto-renews 1 yr; 60d notice`） | `Not found` | 自动续约通知期 ≥60 天标黄 |
| 4 | `Change of Control / Assignment` | 控制权变更或转让是否须对方事前书面同意（`Consent Required` / `Permitted for M&A` / `Silent`） | `Not found` | `Consent Required` 标红 |
| 5 | `Governing Law & Venue` | 准据法与争议解决机构/法院 | `Not found` | 非惯常法域标黄 |
| 6 | `Liability Cap & Carve-outs` | 一般责任上限 + 例外/超级上限 | `Not found` | 无上限或含广泛 Indemnity 标红 |
| 7 | `[自定义列 1]` | `[待填]` | `Not found` | `[待填]` |

---

## 三、引注与异常处置验收标准（QA Gate）

- [ ] 每个非 `Not found` 单元格均绑定了**精确页码/节号（`page`）**与 **30–80 字符逐字原文摘录（`quote`）**；
- [ ] 已运行 `python3 skills/law-cross-border/scripts/tabular_matrix_exporter.py --input <json> --output <file>`，确认**引注缺失数 = 0**；
- [ ] 无法读取或加密的扫描件已在 `Summary` 表明确列明 `UNREADABLE`，未静默漏审；
- [ ] 存在后续修正案（Amendment）的合同已核对最新生效版本并在备注栏标明修正案文件名。
