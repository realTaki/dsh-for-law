# Relativity 证据开示 PDF 逐页提取与证人质询（Deposition）提纲工作流

> 来源归档：无损迁自 `deposition-question-skill`（保留 `extract_relativity_pages.py` 脚本与强制输出结构，并新增 `validate_deposition_outline.py` 确定性校验器）。适用法域：英美法系诉讼（US/UK/Commonwealth Discovery & Deposition）及采用文件开示程序的国际商事仲裁，严禁混入中国大陆民事诉讼程序。

## 核心硬规则（Required Behavior，严禁违反）

1. **先锁定法律理论（Legal Theory）与 PDF 路径**：在未确认我方主张/抗辩的核心法律理论及对手方开示的 Relativity PDF 路径前，不擅自开始起草质询问题。
2. **逐页提取右下角文档编号（Bates / Document ID）**：
   - 运行 `../../scripts/extract_relativity_pages.py` 解析单份或整目录 Relativity PDF；
   - **双编号取小值铁律**：若同一页右下角区域同时出现两个数字编号（例如上层制作号与页内 Bates 号），**必须取较小数值**作为该页的 `selected_document_id`；
   - 对脚本返回 `selected_document_id: null` 的页面，必须显式标出并提醒人工核验（如扫描件 OCR 缺失或页脚被裁切）。
3. **按 Document ID 升序严格分组（严禁合并不同 ID）**：每个 Document ID 独占一个二级标题区块，按数字升序排列，不得把多个 Document ID 揉进同一章节。
4. **每道质询问题强制附带两项铁律要素**：
   - `Reason why we ask this question`（提问的法律理论目的：认证铺垫 / 诱导自认 / 矛盾弹劾）；
   - `Quote from the document to use in deposition in case the opponent party denies`（**逐字原文引文 Verbatim Quote** + 源文件名与页码，用于证人否认时当庭弹劾 Impeachment）。

## 五步执行工作流

### Step 1：确认输入
- 确认我方 Legal Theory（要证明的核心要件或要击穿的对手方抗辩）；
- 确认 Relativity PDF 文件或文件夹路径，以及证人姓名、职位与优先质询主题。

### Step 2：脚本提取逐页文本与 Document ID
```bash
python3 skills/law-cross-border/scripts/extract_relativity_pages.py \
  --input <pdf-folder-or-file> \
  --recurse \
  --output <relativity_pages.json>
```
复核 `selected_document_id` 为 `null` 的页面清单，记录需人工核验页。

### Step 3：建立理论相关性映射（Relevance Map）
将每页标注为三类：
- `supports`（直接支持我方理论，优先用于铺垫与诱导自认）；
- `undermines`（表面不利或与证人先前陈述矛盾，重点用于弹劾与封堵退路）；
- `neutral`（仅作背景或跳过）。

### Step 4：按 Document ID 升序起草单点质询问题
- 每道问题必须**简短、具体、单一事实（Single-Issue Leading Question）**，避免复合问句让证人避重就轻；
- 遵循 **认证铺垫（Authentication / Foundation）→ 关键事实确认（Admission）→ 矛盾弹劾（Contradiction / Impeachment）** 的递增节奏；
- 必须严格使用 [证人质询提纲模板](../../templates/deposition-outline-template.md) / [Word](../../templates/deposition-outline-template.docx)。

### Step 5：确定性格式门禁校验（必跑）
成稿后必须运行校验脚本，确保 0 违规项后再用 `present` 交付：
```bash
python3 skills/law-cross-border/scripts/validate_deposition_outline.py --input <outline.md>
```
脚本自动核验：① Document ID 是否严格升序且无合并；② 每道问题是否均包含 `Reason why we ask`；③ 每道问题是否均包含带文件名与页码的逐字 `Quote`。
