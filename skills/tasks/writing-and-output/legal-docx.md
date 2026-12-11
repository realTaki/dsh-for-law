# 中国法律版式 Word（DOCX）导出与模板填充

用于把起草好的 Markdown 法律文书、报告、合同转换成符合中国律师和法院审阅习惯的 `.docx` 文件，或向现成 `.docx` 模板安全填充 `{{字段名}}` 占位符。全程走零第三方依赖的确定性 Python 脚本，**不让模型手改 Word XML**。

## 一、脚本与四套中国法律排版预设

统一脚本：[legal_docx.py](legal-docx/scripts/legal_docx.py)（仅用 Python 标准库，macOS / Windows / Linux 开箱即用）。

| 预设名（`--preset`） | 适用文书 | 关键排版规范 |
|---|---|---|
| `court-filing` | 起诉状、答辩状、上诉状、仲裁申请书、代理词、律师函 | 近国标公文页边距（上 37mm / 下 35mm / 左 28mm / 右 26mm）、二号黑体居中标题、三号仿宋_GB2312、28 磅固定行距、首行缩进 2 字符、自动右对齐落款 |
| `legal-opinion` | 正式法律意见书、尽调报告、合规评估、类案检索报告、咨询报告 | 黑体分级标题、宋体小四、1.5 倍行距、深色表头＋跨页重复表头、带左竖线提示块、页脚页码 |
| `contract` | 各类合同、补充协议、NDA | 宋体小四、1.35 倍行距、条款层级清晰、规范表格与签章区 |
| `memo` | 法务备忘录、审查清单、会议纪要 | 微软雅黑五号、1.3 倍行距、紧凑现代排版 |

## 二、常用命令

1. **Markdown 稿件导出为法律版式 Word**：
   ```bash
   python3 skills/tasks/writing-and-output/legal-docx/scripts/legal_docx.py md2docx <输入.md> <输出.docx> --preset legal-opinion
   ```
   （省略 `--preset` 时会根据路径自动推断最接近的预设。）

2. **向 `.docx` 模板安全填充字段（保留原样式/合并单元格/勾选框）**：
   ```bash
   python3 skills/tasks/writing-and-output/legal-docx/scripts/legal_docx.py fill <模板.docx> <字段数据.json> <输出.docx> --strict
   ```
   脚本会自动合并 Word 拆碎的 XML Run，替换所有 `{{字段名}}`；加 `--strict` 时若仍有未替换占位符会直接报错拦截。

3. **交付前校验 `.docx` 完整性与漏填占位符**：
   ```bash
   python3 skills/tasks/writing-and-output/legal-docx/scripts/legal_docx.py check <输出.docx>
   ```

4. **批量为目录内的 `.md` 模板补齐成对 `.docx` 模板**：
   ```bash
   python3 skills/tasks/writing-and-output/legal-docx/scripts/legal_docx.py batch-sync skills/
   ```
   默认不覆盖已有手工精修的 `.docx` 模板（如要素式诉状或律所红头模板）；仅传 `--overwrite` 时强制刷新。

## 三、交付约定

- 导出或填充完成后，先运行 `check` 确认无 XML 损坏且无残留 `{{...}}`（空白模板交付除外），再用 `present` 把 `.docx` 推送到右侧文件卡供用户下载或在 Word / WPS 中精修。
- 涉及多轮改稿时，保留 `.md` 源稿修改后再重新导出新版本 `.docx`（使用新文件名，避免覆盖旧文件卡）。
