# 多合同批量矩阵提取与条款对比指南（Tabular Contract Review）

> 适用场景：跨境并购尽调、大批量境外客户/供应商合同（PDF / DOCX）条款抽查、跨合同核心字段横向对比（如 Parties、Effective Date、Term、Auto-Renewal、Governing Law、Change of Control、Liability Cap），并生成带**精确页码引注与原文摘录**的结构化 Excel / CSV 矩阵。  
> 参考来源：基于 `alphalaw-skills/tabular_review_lawvable` 方法论独立重写与脚本化增强。  
> 配套 Schema 模板：[多合同批量矩阵提取定义与验收表](../../templates/tabular-review-schema.md)  
> 配套校验与导出脚本：[多合同矩阵引注校验与导出脚本](../../scripts/tabular_matrix_exporter.py)

---

## 一、核心原则：无引注不入表（No Citation, No Cell）

大批量审合同时，LLM 最容易犯的致命错误是**把 A 合同的条款张冠李戴到 B 合同**，或**给出模糊结论却无法回溯原文页码**。因此每条提取单元格必须同时绑定三要素：

1. **`value`**：标准化提取值（如 `Delaware`、`12 months fees`；确实未约定时必须明确填 `Not found`，严禁留空或猜测）；
2. **`page` / `section`**：精确页码（PDF）或条款节号（DOCX，如 `Section 9.2`）；
3. **`quote`**：**30–80 字符的逐字原文摘录**（Verbatim Context Quote），方便合伙人或客户悬停批注直接复核。

---

## 二、五步标准化批量审查流程

### Step 1：锁定三项前置输入
启动前向律师/用户确认：
1. **待审合同目录路径**（支持递归扫描 `.pdf` 与 `.docx`）；
2. **输出文件名与格式**（`.xlsx` 带超链接与批注优先；无 `openpyxl` 环境自动降级 `.csv` + 独立引注列）；
3. **待提取列清单（Schema）**：每列须写清字段名、提取口径与缺失默认值（例如 `Change of Control`: 是否要求对方事前书面同意，未约定填 `Not found`）。

### Step 2：文件盘点与批次切分
- 先遍历目标文件夹统计合同总数、文件格式与加密/扫描件风险；
- 大批量文档（如 15–100 份）按每批 **3–5 份合同**分组并行提取，避免单次上下文塞入过多合同导致跨文档混淆（Cross-Document Contamination）。

### Step 3：结构化 JSON 逐份提取
每份合同按统一 JSON 结构落盘，便于后续确定性脚本校验与合并：

```json
{
  "results": [
    {
      "document": "MSA_Acme_2025.pdf",
      "path": "/abs/path/to/MSA_Acme_2025.pdf",
      "extractions": [
        {
          "column": "Parties",
          "value": "Acme Corp and Beta Inc.",
          "page": 1,
          "quote": "entered into between Acme Corp and Beta Inc.",
          "confidence": "high"
        },
        {
          "column": "Change of Control",
          "value": "Not found",
          "page": null,
          "quote": "No change of control or anti-assignment restriction located in Section 12."
        }
      ]
    }
  ]
}
```

### Step 4：确定性脚本校验与矩阵导出
严禁直接让模型手写大段 Markdown 表格交差！将汇总后的 JSON 交给脚本执行三项确定性检查并导出双工作表矩阵：
- **Schema 齐套校验**：核查每份文档是否遗漏了应提取列；
- **引注完整性校验**：凡 `value != "Not found"` 但缺失 `page` 或 `quote` 的单元格一律标红告警；
- **Excel 双工作表输出**：
  - `Document Review` 表：每行一份合同，单元格写入提取值，附带 `file://<path>#page=<N>` 超链接（PDF）及批注 `Page <N>: "<quote>"`，支持按置信度/缺失状态自动着色（绿=高置信、黄=待人工复核、红=未找到或引注缺失）；
  - `Summary` 表：自动统计总文档数、每列命中率、`Not found` 数量、引注缺口数及导出日期。

```bash
# 校验提取 JSON 并导出带批注与超链接的 Excel 矩阵（若环境未装 openpyxl 则用 --output matrix.csv）
python3 skills/law-cross-border/scripts/tabular_matrix_exporter.py \
  --input extractions.json --output review_matrix.xlsx
```

### Step 5：异常文件与人工复核兜底

| 异常场景 | 强制处置规范 |
| --- | --- |
| **扫描件 / 加密 PDF 无法读取** | 在 Summary 表记录失败文件名与原因，矩阵中对应行标为 `UNREADABLE`，不得静默跳过 |
| **条款未约定（Not found）** | `value` 统一填 `Not found`，并在 `quote` 栏简要说明已排查的对应章节 |
| **低置信度 / 存在歧义表述** | 标 `confidence: "medium"`（导出标黄），提醒律师点击页码超链接复核原件 |
| **同一合同多份修正案（Amendments）** | 必须在矩阵中体现修订关系，以最新生效修正案覆盖原主协议条款并注明修正案文件名 |

---

## 三、常见高频提取列组合（开箱即用）

- **并购尽调标准 8 列**：`Parties` | `Effective Date` | `Term & Auto-Renewal` | `Termination for Convenience` | `Change of Control / Assignment` | `Governing Law & Venue` | `Liability Cap & Carve-outs` | `Exclusivity / MFN`
- **商业租约标准 6 列**：`Landlord & Tenant` | `Premises & Term` | `Base Rent & Escalation` | `Renewal Option` | `Assignment / Sublease` | `Default & Cure Period`

---

## 四、标准交付件

按 [多合同批量矩阵提取定义与验收表](../../templates/tabular-review-schema.md) 确认列定义，最终以脚本导出的 `.xlsx`/`.csv` 矩阵连同校验汇总一并交付。
