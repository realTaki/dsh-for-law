# 电子证据长截图切分与诉讼分页 PDF 制作

> 来源归档：基于 MIT 许可证改编并增强自 `ByronLeeeee/long-image-to-pdf`（`references/byron-legal/skills/long-image-to-pdf/`）。保留其全部实务护栏与切分逻辑，扩展了 **Pillow 自动降级双引擎**、**整目录批量处理**、**原图 SHA-256 哈希固定** 与 **PDF 文件头完整性校验**。

## 适用范围与红线

- **适用**：将微信/钉钉/企微聊天记录长截图、电商/社交平台网页全页长截图、电子合同/后台流水超长截图，按可控重叠区间自动切分并排版为符合中国法院立案与质证习惯的 A4 分页 PDF，同时生成原图哈希清单与电子证据目录。
- **原始载体铁律**：生成的分页 PDF 仅用于法庭阅卷与书面举证。**严禁覆盖、裁剪或删除原始完整长图**，也不可替代原始手机/电脑载体（开庭质证仍须携带原始存储设备或公证/区块链存证文件）。

## 配套模板与确定性脚本

- **确定性切图与排 PDF 脚本（必跑）**：`long-image-evidence-pdf/scripts/slice_and_pdf.py`（兼容 Python 3.9+；优先 `reportlab` + `Pillow` 生成带细网格边框的 A4 PDF，若环境未装 `reportlab` 自动降级为 `Pillow` 原生 A4 网格拼页 PDF，绝不因缺包崩溃）。
- **双格式证据目录模板**：[电子数据长截图证据目录与哈希固定说明](long-image-evidence-pdf/templates/electronic-evidence-index.md) / [Word](long-image-evidence-pdf/templates/electronic-evidence-index.docx)。

## 命令用法（单图与整目录批处理）

### 1. 单张长截图转换（默认自动清理中间切片，推荐）
```bash
python3 skills/tasks/writing-and-output/long-image-evidence-pdf/scripts/slice_and_pdf.py \
  --source "/abs/path/long_chat.png" \
  --out-dir "/abs/path/output" \
  --pdf-name "证据1-微信聊天记录.pdf" \
  --cleanup \
  --manifest "/abs/path/output/evidence_manifest.json"
```

### 2. 整目录批量处理（多张长截图一键出 PDF + 哈希清单）
```bash
python3 skills/tasks/writing-and-output/long-image-evidence-pdf/scripts/slice_and_pdf.py \
  --source-dir "/abs/path/raw_screenshots" \
  --out-dir "/abs/path/output_pdfs" \
  --cols 2 --rows 2 --layout grid \
  --cleanup \
  --manifest "/abs/path/output_pdfs/batch_manifest.json"
```

### 核心参数调优指南（实务踩坑对照）
| 证据场景 | 推荐参数 | 理由与踩坑防范 |
| --- | --- | --- |
| **微信 / 手机端窄长截图** | `--slice-height 2000 --overlap 200 --cols 2 --rows 2 --layout grid` | 手机截图细长，A4 页面放 2×2 四格最省纸且字号清晰；200px 重叠区可确保跨页聊天泡泡、时间条不断字，便于法官核对连续性 |
| **网页全屏 / 宽幅后台流水长截图** | `--slice-height 1600 --overlap 220 --cols 1 --rows 2 --layout grid`（或 `1×1`） | 宽图硬塞 2 列会缩成蚂蚁字无法质证，必须用单列布局 |
| **需要从上到下按列阅读** | `--layout column` | 默认 `grid` 为先行后列（左→右、上→下）；如习惯左列读完再读右列，切换为 `column` |
| **极短尾段碎图防空白** | 脚本自动处理 | 末尾剩余高度不足 `0.5 × overlap` 时自动跳过，防止最后一页出现仅含重复页脚的无意义残片 |

## Agent 执行硬护栏（Guardrails）

1. **默认加 `--cleanup`**：除非用户明确要求保留中间切片小图，否则一律带 `--cleanup` 避免产生几十张临时图片污染工作区。
2. **统一传绝对路径**：调用脚本前先解析 `~` 与相对路径，避免工作目录切换导致找不到原图。
3. **严禁尝试用文本工具读取生成的 PDF**：输出的 PDF 是纯图像型二进制文件，**不要**对它运行 `cat`、`view_file`（文本模式）或文本提取工具核对内容；只核对脚本标准输出的 `STATUS: Success`、`PDF_VALID: true`、`SHA256`、切片数与页数，再把生成的 PDF 路径交付用户。
4. **同步附交电子证据目录**：批量出完 PDF 后，可基于 `--manifest` 输出的 JSON（含原图文件名、像素尺寸、SHA-256、PDF 页数）套用 [电子数据证据目录模板](long-image-evidence-pdf/templates/electronic-evidence-index.md) 生成配套书面证据清单。
