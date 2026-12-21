# 涉外民商事争议与国际商事仲裁

用于处理涉外民商事诉讼、国际商事仲裁、域外送达与取证，以及外国法院判决或仲裁裁决的承认与执行。启动前先走[涉外前置门禁](../workflows/jurisdiction-gate.md)。

## 核心核查维度

1. **管辖权与仲裁协议效力**：核查仲裁条款的病理风险（机构名称不清、或裁或审、先诉后仲）、仲裁地法对可仲裁性与协议效力的要求，以及平行诉讼／禁诉令（Anti-Suit Injunction）风险。
2. **跨境保全与临时措施**：核查仲裁前／仲裁中财产保全、行为保全或紧急仲裁员（Emergency Arbitrator）机制的可行性，以及内地与香港等特别保全安排的适用条件。
3. **域外送达、时限与证据形式**：核查《海牙送达公约》／双边条约路径、涉外特别答辩与上诉期间、域外证据公证认证或海牙附加证明书（Apostille）要求，以及普通法系下的文件披露（Discovery / Document Production）范围与法律职业特权（Legal Privilege）。
4. **承认与执行路径**：核查目标执行地是否为《纽约公约》缔约方、是否存在公共政策或程序瑕疵抗辩风险；法院判决核查双边司法协助协定或互惠关系。

## 专项工作流与工具

- **普通法系证据开示与证人质询（Relativity Deposition）**：处理对手方开示的 Relativity PDF 证据包、逐页提取右下角 Document ID（双编号取小值规则）并起草按 DocID 升序分组、逐题附 `Reason` 与 `Verbatim Quote` 的质询提纲，读[Relativity 证人质询工作流](../references/dispute-arbitration/deposition-question-builder.md)，配套[质询提纲模板](../templates/deposition-outline-template.md) / [Word](../templates/deposition-outline-template.docx)、`../scripts/extract_relativity_pages.py` 与 `../scripts/validate_deposition_outline.py`。
- **美国传票（Subpoena）实务操作与应对（FRCP Rule 45 / FRCrP Rule 17）**：涉及美国联邦/州法院传票签发、100 英里地理限制与证人费/里程费预付、收到传票后的 Litigation Hold 与 5 字段 Privilege Log、FRCP 45(d)(3) 强制/裁量撤销与 AEO 保护令及 4 套全流程核查清单，读[美国传票实务操作与应对指南](../references/dispute-arbitration/us-subpoena-guide.md)。

## 交付与边界

- 策略方案、程序时间表、证据与承认执行评估矩阵落本地文件并复核后用 `present` 交付；对话区只报关键管辖／时限风险与优先行动。
- 涉及外国程序法或当地法院实务规则时，明确标明须由当地执业律师复核，不编造外国法院时限或判例。
