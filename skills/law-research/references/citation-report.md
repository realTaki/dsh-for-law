# 引用核验 HTML 报告

命令（按技能实际安装位置定位脚本）：

```sh
node /path/to/law-research/scripts/citation-report.mjs report.json citation-review.html
```

输入是 UTF-8 JSON：`{"title":"文稿 · 引用核验","items":[...]}`。`items` 按文稿出现顺序传入，每项填：

| 字段 | 填写方式 |
| --- | --- |
| `file`, `location` | 文件显示名和可回查位置（例如 `第 42 行` 或 `第 3 页第 2 段`），不要写无关的绝对路径 |
| `citation`, `context` | 原引用与包含它的最短必要原文片段；保留原文，不用模型改写 |
| `stage` | `local`（本地初筛）、`source`（确实回读核验来源） |
| `status` | `version`（版本待核）、`number`（条号待核）、`case`（案号待核）、`unverified`（待核）、`local-match`（本地命中）、`partial`（仅部分核实）、`mismatch`（与原文不符）、`supported`（原文支持） |
| `note`, `source` | 核验意见及下一步；`source` 在 `stage: source` 时必填，写可复核的来源名称、URL 或页/条定位 |

`partial`、`mismatch`、`supported` 仅用于已回读来源的记录。先显示问题和待核项，本地命中与原文支持的项目折叠；分组内保留输入顺序。计数是列入报告的记录数，不能当作全文扫描覆盖数。多条定位相同的引用可各记一项。

输出是无脚本、无外部资源的单页 HTML；请写入获准的交付目录和新文件名（不会覆盖现有文件）。排版完成后只交付必要的报告，不默认把中间 JSON 当作交付物。工具不可用时，仍可用普通清单交付。报告仅渲染输入的核验记录，不自动查法、不更改文稿，也不自动弹开 DSH 侧栏。
