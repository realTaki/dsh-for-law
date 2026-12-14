# 诉讼可视化（时间轴 / 法律关系图 / 证据矩阵 / 争点对照）

把案情、主体关系、证据与争议焦点整理为**离线可交互、可按 A4 打印的单文件 HTML 诉讼可视化图表**（五个视图：时间轴、法律关系图、证据矩阵、争点对照、证据缺口；CSS/JS/SVG 全内联，零外部网络依赖）。

> 适用场景：庭前梳理、客户汇报、团队讨论、模拟法庭或复盘案件；不用于替代正式法律意见书（综合分析类网页报告走 [单文件 HTML 法律报告](html-report.md)）。

## 一、律师无感工作流（律师只需核对要点，不手写 JSON）

1. **抽取案情与证据**：从用户提供的起诉状、答辩状、合同、往来函件、转账流水或聊天记录中提取当事人、法律关系、按日期排列的事件、待证事实、证据清单、争议焦点与证据缺口；
2. **组织结构化 `case.json`**：严格参照 [样例案件 JSON 模板](litigation-viz/templates/sample-case.json) 生成 JSON 文件；
3. **先跑确定性校验脚本**（拦截悬空引用与遗漏证据缺口）：
   ```bash
   python3 skills/tasks/writing-and-output/litigation-viz/scripts/validate_litigation_viz.py <case.json>
   ```
4. **渲染离线单文件 HTML**：
   ```bash
   node skills/tasks/writing-and-output/litigation-viz/scripts/render_litigation_viz.mjs <case.json> -o <案件名-诉讼可视化.html>
   ```
5. **交付预览**：用 `present` 推送生成的 HTML 到右侧预览面板（打印时会自动展开全部五个视图，方便 A4 纸质核对或导出 PDF）。

## 二、案件 JSON Schema 要点

完整示例见 [sample-case.json](litigation-viz/templates/sample-case.json)：

- `title`（必填）：案件标题；`caseNo`：案号（可选）；`summary`：一句话案情概要；
- `side`：`plaintiff`（原告/申请人视角）｜`defendant`（被告/被申请人视角）｜`neutral`（中立梳理）；
- `parties[]`：`{ id, name, role }`；`relations[]`：`{ from, to, label }`（`from`/`to` 必须命中 `parties[].id`）；
- `events[]`：`{ date, actor, fact, evidence: ["E1"], significance: "🔴"|"🟡"|"⚪", kind: "contract"|"payment"|"court"|"notice"|"injury"|"other", note }`；
- `facts[]`：`{ id: "F1", text }`；`evidence[]`：`{ id: "E1", name, proves: ["F1"], status: "已取得"|"待补强"|"缺失" }`；
- `issues[]`：`{ point, ours, theirs, evidence: ["E1"], tip }`；
- `gaps[]`：字符串数组，显式列出缺失证据、待补强事项与程序风险。

## 三、实务边界与踩坑提醒

1. **严禁脑补事实或日期**：只画用户材料中已出现的事实；时间不明的注明“待核实”，缺失凭证的必须写入 `gaps[]`，且不要给无证据支持的事实硬挂无关证据（渲染器会自动在证据矩阵里把零证据事实标红）。
2. **保留证据溯源**：在 `events[].note` 或 `evidence[].name` 中尽量保留来源文件名、页码或关键引文，方便庭前按 A4 打印稿核对原件。
3. **明确免责定位**：诉讼可视化图属于案件梳理与沟通工具，不构成正式法律意见，须经承办律师复核后用于庭审或客户汇报。
