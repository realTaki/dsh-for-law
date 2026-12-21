# 虚构示例

全部证据都是明确标注的教学材料，不是真实案件结论。示例使用未来评估日以演示算法；截至2026-10-13，新基准尚未施行。

| 文件 | 演示与预期 |
|---|---|
| social-insurance-unknown-serious.json | 第30项欠80万/应缴200万，较重条件候选80万至160万；其他严重情节未知，严重分支仍待核，不能先判无严重情节 |
| missing-and-disputed-facts.json | 限缴文书等待核/有争议，不能因文件未提供认定不存在，也不能自动确认可罚 |
| late-filing-cap-and-period-merge.json | 第16项14条事件按七个相同申报期合并，人工确认较轻/单位及统计范围后算min(100×7,500)=500；不推定所有累计上限均为单案或全年 |
| platform-rolling-window-and-suspension.json | 第66项两条违法记录跨自然年而在连续12月内，责令期限后仍未改正；严重候选10万至50万及责令停业整顿分别显示 |
| human-confirmed-tax-multiple.json | 第19项无自动事实归类；人工选择19-2及基数123456.78，金额61728.39至123456.78；补充可以最低标准仍由人工审查 |
| pre-effective-date-blocked.json | 2026-10-13决定，明确不适用新表；即使有算术结果也仅文本预览 |

例如：

```shell
python scripts/review.py evaluate examples/social-insurance-unknown-serious.json
python scripts/review.py calculate examples/human-confirmed-tax-multiple.json
```

不要只阅读fine字段；必须先读version_gate、missing_facts、candidates、conflict_review、其他后果和人工审查事项。
