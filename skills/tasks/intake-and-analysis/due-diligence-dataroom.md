# 投融资与并购尽调资料室搭建、缺口审计与就绪度评估

> 来源归档：深度整合 `due-diligence-dataroom`（完整 8 大目录分类、0–100 权重评分模型、SAFE / Series A / M&A 分轮次清单与 Red Flags 升级红线）与 `due-diligence-analyst`（企业主体、股权穿透与关联方核查框架），并与本工作台 [尽调底稿全量入账与八栏证据矩阵](diligence-evidence-matrix.md) 及 [交易交割检查表与关键路径追踪](closing-checklist.md) 衔接。

## 适用范围与边界

- **适用**：企业融资（SAFE / 天使 / A 轮 / B 轮）或并购（卖方筹备 / 买方接收）阶段的虚拟资料室（VDR / Data Room）目录搭建、现有文件盘点与缺口审计（Gap Analysis）、0–100 尽调就绪度评分（Readiness Score）、投资者/买方可读目录索引生成及红旗事项识别。
- **不适用**：替代审计师出具审计报告、替代律师就具体高危合同条款出具正式法律意见（发现 Red Flags 须转 `law-contract` 或 `law-compliance` / `law-cross-border` 深度审查）；上市公司 SEC/证监会公开定期报告披露另走专项流程。

## 必读参考与配套工具

1. **分轮次完整清单、8 大目录树与 Red Flags 红线**：[尽调资料室分轮次清单与红旗指引](due-diligence-dataroom-refs/round-checklists-and-redflags.md)（完整保留 8 大标准目录、权重体系、SAFE / Series A / M&A 清单与红旗触发条件）。
2. **双格式交付模板**：[尽调资料室就绪度与缺口审计报告](due-diligence-dataroom-refs/dd-readiness-gap-report.md) / [Word](due-diligence-dataroom-refs/dd-readiness-gap-report.docx)。
3. **确定性资料室扫描与评分脚本（必跑）**：`due-diligence-dataroom-refs/dataroom_auditor.py`（零依赖 Python 3.9+，支持：① `--dir <本地资料室目录>` 直接扫描真实目录树；② `--manifest <清单.json>` 按清单审计；按 `--deal-type safe|series_a|ma_sellside` 自动计算加权 0–100 就绪度得分、输出缺件清单与阻断红旗）。

## 七步实务工作流

1. **锁定交易类型与法域**：明确是 `SAFE / Pre-Seed`、`Series A / 定价融资` 还是 `M&A 卖方/买方尽调`，确认境内人民币架构还是境外红筹/VIE/特拉华公司架构（境外架构衔接 `law-cross-border`）。
2. **目录扫描与入账盘点**：优先运行 `dataroom_auditor.py` 扫描现有本地文件夹或清单 JSON，区分 `已备完整`、`部分缺失/未签署/过期` 与 `完全缺失`。
3. **中国企业主体穿透核查（境内标的公司必查）**：结合工商登记核查企业全称、实缴与认缴出资（注意 2023 年新《公司法》5 年实缴期）、股权代持/质押、实际控制人、关联方与历史重大变更，标注核验渠道（国家企业信用信息公示系统/企查查/天眼查）与核验日期。
4. **计算 0–100 就绪度得分与评级**：
   - 权重基准：公司主体与治理 15%、财务与税务 25%、股权结构表（Cap Table）15%、重大商业合同 15%、知识产权 10%、劳动与人事 10%、合规诉讼与保险 10%。
   - 评级口径：`90–100`（可直接开放投资人/买方）、`75–89`（轻度补件 1–2 周可开放）、`50–74`（存在关键缺口暂缓开放）、`< 50`（不可开放，须立即整改）。
5. **识别 Red Flags 并升级**：凡触及[红旗清单](due-diligence-dataroom-refs/round-checklists-and-redflags.md)中的任一项（如创始人未签知识产权归属/职务发明协议、股权架构与工商/Cap Table 账实不符、核心营收单一客户依赖 > 40% 且无书面续签合同、欠税或未决重大诉讼、控制权变更条款未获同意），必须标红 `RED_FLAG` 并提示交由交易律师专项处理。
6. **生成规范 VDR 编号索引与文件摘要**：为 01–08 目录内文件生成统一编号索引（`01.01`、`02.01`…）和 2–3 句投资人速读摘要；敏感商业秘密（如全量客户单价、核心源码）建议设置“二阶段（Clean Team / Stage 2）”受限访问权限。
7. **最终复核与交付**：套用[缺口审计报告模板](due-diligence-dataroom-refs/dd-readiness-gap-report.md)输出 `.md` 与 `.docx`，用 `present` 交付右侧预览；对话区仅汇报综合得分、评级、Top 3 阻断缺口与 Red Flags。
