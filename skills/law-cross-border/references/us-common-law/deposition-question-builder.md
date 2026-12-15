# 普通法证言取证质询准备指南（Relativity Deposition Question Builder）

> 适用法域：美国联邦/州民事诉讼及英美普通法系证据开示（Discovery）与庭前宣誓证言取证（Deposition）。  
> 来源归档：`references/skillhub-skills/unpacked/097--clawhub_chipmunkrpa--deposition-question-skill/`  
> 配套交付模板：[证言取证质询提纲模板（按 Doc ID 编排）](../../templates/deposition-outline-template.md)  
> 配套提取与校验脚本：[Relativity Bates 编号提取与提纲完整性校验脚本](../../scripts/bates_index_validator.py)

---

## 一、核心原则与强制前置输入

在阅读对方提交的 Relativity 导出证据包（Production PDF）并起草任何质询问题前，**必须先向律师/用户确认两项输入**：

1. **案件法律主张与证明理论（Legal Theory）**：明确本方要证明或反驳的核心法律要件与事实命题（严禁在没有证明理论时泛泛提问）。
2. **证据 PDF 路径与证人信息**：获取对方开示的 PDF 文件/目录路径，以及（如有）被质询证人姓名、职务与优先攻防议题。

---

## 二、Relativity 页脚 Bates / Document ID 提取铁律

英美诉讼中，对方通过 Relativity 平台导出的 PDF 证据包常在**每页右下角**印有 Bates 编号或内部控制号（Control Number）。实务中极易因看错页码导致庭审弹劾（Impeachment）时引用错位：

1. **定位区域**：锁定每页**右下角区域**（默认取页面右侧 35% 宽度 × 底部 15% 高度）。
2. **双号取小规则（Smaller-Number Rule）**：若同一页右下角同时出现两个数字编号（例如同时存在批次流水号与文档起始控制号、或旧 Bates 号与新 Bates 号），**一律选取数值较小的编号**作为该页的 `selected_document_id`。
3. **空编号人工复核红线**：若某页右下角未识别到合法数字编号（`selected_document_id` 为 `null`，常见于扫描件模糊或无章页），**严禁猜测或顺延补号**，必须单独标红交由律师人工核对原件。

---

## 三、五步标准化质询准备流程

### Step 1：收集输入与锁定证明目标
- 逐字记录用户的 `Legal Theory`，并用 1–3 句话提炼为可验证的事实子命题（例如：① 证人是否在签约前已知晓核心缺陷；② 证人是否绕过合规审批发送了该邮件）。

### Step 2：批量提取每页文本与 Document ID
- 使用配套脚本批量解析 Relativity PDF 文件夹，输出结构化 JSON 并自动报告无编号页面数量：

```bash
python3 skills/law-cross-border/scripts/bates_index_validator.py extract \
  --input ./productions/ --recurse --output ./relativity_pages.json --pretty
```

> 注：PDF 提取子命令需本机已安装 `pdfplumber`（`python3 -m pip install --user pdfplumber`）；若仅做质询提纲校验，运行 `validate-outline` 子命令完全零第三方依赖。

### Step 3：建立证据相关性映射（Relevance Map）
- 对照 `Legal Theory`，将每页证据划分为三类：
  - **`supports`（直接支持我方主张）**：优先起草“确认事实 + 锁定自认（Admission）”问题；
  - **`undermines`（表面不利或与证人先前陈述矛盾）**：用于起草“设套锁定 + 弹劾反击（Impeachment）”问题；
  - **`neutral`（中性/背景材料）**：仅在需要补齐时间线或建立文件真实性（Foundation）时采用。

### Step 4：按 Document ID 分组起草单点质询问题
- **排序与分组硬规则**：
  - 所有问题必须**严格按 Document ID 升序排列**；
  - **严禁把不同 Document ID 合并在同一个章节下**。
- **三段式递进提问技巧**：
  1. **真实性与基础铺垫（Authentication & Foundation）**：先确认文件来源、收发人、签署/发送时间及证人是否曾阅读或保存该文件；
  2. **单一事实自认（Single-Issue Admission）**：每个问题只问**一个具体客观事实**（封闭式是非题优先），避免复合问句（Compound Question）给证人留闪避空间；
  3. **否认反击弹劾（Contradiction & Impeachment）**：预设证人否认或推诿时的逐字原文引用，直接用对方自己写过的话击穿证言。

### Step 5：强制三要素校验与落盘
- **每条问题下必须同时具备两项子栏**（缺一不可）：
  - `Reason why we ask this question`（提问战略意图：该问题如何推进法律主张）
  - `Quote from the document to use in deposition in case the opponent party denies`（证人否认时的逐字弹劾原句 + 精确出处 `<PDF文件名>, page <页码>`）
- **无可靠原句时的兜底标注**：若确实找不到可直接支撑的逐字原文，严禁编造或改写，必须如实标注：
  `[No direct quote located - manual verification required]`
- 起草完成后，运行零依赖脚本对 Markdown 提纲做确定性完整性校验（检查 Doc ID 升序、每题是否遗漏 Reason/Quote/Source、是否存在待人工复核占位符）：

```bash
python3 skills/law-cross-border/scripts/bates_index_validator.py validate-outline \
  --input ./deposition_outline.md
```

---

## 四、高频踩坑点（Pitfalls）

1. **在提问中夹带法律结论而非客观事实**：问证人“你当时是不是违约/欺诈了？”必然被对方律师以 `Calls for a legal conclusion` 提出异议；应拆解为具体时间、邮件内容、知情状态和行为动作。
2. **改写原文当成“直接引语”**：庭审弹劾要求一字不差（Verbatim）；若把概括句放进双引号里，现场核对原件时会直接削弱律师公信力。
3. **跨 Document ID 混编**：导致现场出示 Exhibit 时翻页混乱、记录员（Court Reporter）难以准确关联笔录与证据编号。
4. **未保留出处文件名与页码**：多批次补充开示（Supplemental Productions）中可能出现重名附件，必须同时标明 `PDF 文件名 + 页码 + Doc ID`。

---

## 五、标准交付模板

最终质询提纲按 [证言取证质询提纲模板（按 Doc ID 编排）](../../templates/deposition-outline-template.md) 输出并落盘交付。
