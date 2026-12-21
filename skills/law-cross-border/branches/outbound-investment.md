# 企业出海、跨境投融资与境外尽调

用于处理中国企业出海设立实体、跨境并购与投融资交易结构、境外法律尽职调查及跨境监管审批要点。启动前先走[涉外前置门禁](../workflows/jurisdiction-gate.md)。

## 核心核查维度

1. **出海路径与控股架构**：比较直接设立子公司／代表处、合资（JV）与中间控股平台（如香港、新加坡等）在监管审批、税务协定、外汇回流与退出上的权衡。
2. **中国境内出境监管**：核查发改委／商务部门 ODI 备案或核准、外汇登记及涉及敏感行业／技术出口的前置审批要求。
3. **东道国准入与外资审查**：核查目标法域外商投资安全审查（如美国 CFIUS、欧盟 FDI 审查等）、行业准入牌照及本地董事／实质经营要求。
4. **跨境交易与境外尽调**：梳理数据室（Data Room）尽调清单、红旗问题分级（Deal-breaker / Price-chip / Post-closing）、交割先决条件（CPs）及交易文件协调（SPA／SHA／Disclosure Letter）。

## 交付与边界

- 尽调清单、红旗报告、架构比较表与交易进度矩阵落本地文件后用 `present` 交付；对话区只列关键审批障碍、核心风险点与待确认事项。
- 涉及境外公司法、税法及当地监管备案口径时，明确标明须由当地执业律师与税务师复核。

## 已挂载专项指南与工具（按需读取）

- [跨境投融资与并购尽调数据室审计指南](../references/outbound-investment/ma-dataroom-audit.md)：国际机构标准九大目录（01 Corporate – 09 Business）、SAFE/Series A/M&A 分阶段必备清单、十大交易阻断级红旗（IP Assignment / 409A / Change of Control / Copyleft）与就绪度评分模型。
- [多合同批量矩阵提取与条款对比指南](../references/us-common-law/tabular-contract-review.md)：跨境并购大批量英文合同条款抽查与带精确页码/原文摘录的 Excel 矩阵导出方法。
- [尽调数据室缺口扫描与就绪度评分脚本](../scripts/dataroom_readiness_scorer.py)：支持扫描本地 DataRoom 目录或 JSON 清单，按标准化 100% 权重自动输出缺口报告与 Deal-Stopper 清单。
