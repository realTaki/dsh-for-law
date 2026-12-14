# 合同自动续约与取消窗口追踪分支

用于追踪带有自动续约条款的商业协议（尤其是 SaaS 订阅、供应商框架协议、租赁与外包协议），在取消通知窗口关闭前发出分级预警，防止“没人把合同读第二遍”导致的被动自动续约或无上限涨价。

## 续约台账核心字段规范

每条续约记录（可使用 JSON / CSV 台账或从单份合同审查交接）应包含以下关键字段：

- **基础识别**：`counterparty`（对方当事人）、`agreement`（协议名称）、`clm_id`（合同编号）、`business_owner`（业务负责人）、`status`（active / cancelled / renewed）。
- **期限与滚动续约规则**：同时保留 `signed_date`（签署日）、`initial_term_end`（初始到期日，供留档）与 **`current_term_end`（当前周期到期日）**。**所有取消截止日一律从 `current_term_end` 倒算**，不从初始到期日算。
- **通知与送达缓冲**：`notice_period_days`（提前通知天数）、`notice_method`（email / EMS / 挂号信 / 专人递送等）、`transit_buffer_days`（邮寄或送达在途缓冲天数，如邮件通常为 0，挂号信/EMS 按合同约定送达生效规则预留 3–5 天）。
- **三个必须分开记录的截止日**：
  1. `cancel_by_calendar`：自然日取消截止日（`current_term_end - notice_period_days`）。
  2. `cancel_by_effective`：**工作日回退后的有效截止日**——若自然截止日落在周末或合同约定管辖地的法定节假日，必须向前**回退至最后一个工作日**（绝不顺延），且同时保留两个日期与回退说明。
  3. `send_by_effective`：**实际必须发出通知的最后日期**（`cancel_by_effective - transit_buffer_days`），**所有预警倒计时一律以 `send_by_effective` 触发**。
- **商业风险标注**：`annual_value`（年度金额）、`price_on_renewal`（如“当时价目表（无上限）”或“涨幅不超过 5%”）、`notes`（替代供应商、历史谈判要点）。

## 四种运行模式

### 模式 1：录入续约（来自合同审查交接）
- 在完成 SaaS/MSA（[SaaS-MSA 审查参考](../references/saas-msa-review.md)）或供应商协议审查（[供应商协议审查参考](../references/vendor-agreement-review.md)）提取到自动续约条款时，按上述字段整理并追加至用户指定的台账文件。

### 模式 2：即将到来的取消窗口预警（默认 90 天）
- 默认扫描未来 **90 天**（用户可指定其他天数，如 180 天），按半开区间分为三级紧急度：
  - 🔴 **0–13 天**（极紧急：须立即确认并准备不续约通知）
  - 🟠 **14–44 天**（高优先：启动业务评估与替代供应商比价）
  - 🟡 **45–89 天**（提前筹备：通知业务负责人排期复审）
- 输出必须附带具体建议操作：指明联系哪位业务负责人、高亮所有**定价无上限**的协议（在失去谈判筹码前获取替代报价）。

### 模式 3：从现有合同库／工作区批量补录
- 若台账为空且用户提供了本地合同目录或已授权的合同台账导出表，先提取续约字段补建台账，再执行确定性日期测算。

### 模式 4：已错过的取消窗口（坏消息报告）
- 对 `send_by_effective < 基准日` 的合同单独列出“已错过取消窗口”清单，并给出三项现实补救路径：
  1. 立即与对方协商逾期取消（虽未必成功，但在续约正式生效前值得沟通）；
  2. 接受本轮续约，但立刻将**下一周期的 `current_term_end` 与新取消截止日**登记入账，避免再次错过；
  3. 回查原协议是否存在其他单方终止权（如无因随时解约、SLA 违约解约或涨价异议解约权）。

## 强制脚本核算（严禁心算日期）

凡涉及取消截止日倒推、周末回退、在途缓冲扣减及红橙黄分级，**必须**调用确定性脚本计算：

```bash
# 单份合同核算
python3 skills/law-contract/scripts/renewal_deadline_calc.py \
  --term-end 2026-06-15 --notice-days 60 --transit-buffer 3 \
  --as-of 2026-04-01 --counterparty "Acme SaaS" --agreement "平台订阅协议" --uncapped

# 批量台账（JSON / CSV）扫描
python3 skills/law-contract/scripts/renewal_deadline_calc.py \
  --register <台账路径.json或.csv> --as-of <YYYY-MM-DD> --window-days 90
```

> 脚本自动完成周末回退至上一周五；如涉及中国大陆或合同约定管辖地的**法定节假日（如春节、国庆调休）**，须按当年官方放假安排二次核对并注明。

## 执行关口与边界

- **非律师执行关口**：追踪续约日期属于信息整理；而**发出不续约通知、放任自动续约生效或签署续约协议**均直接产生法律后果。若操作人为非执业律师，行动前必须先经法务负责人或执业律师审阅确认。
- **本分支不做的事**：不直接代为取消合同、不替业务决定是否续约、也不在未经用户提供原件时凭空猜测合同续约条款。

## 模板与交付门禁

- 使用[合同续约与取消窗口预警报告模板](../templates/renewal-alert-report.md)成稿。
- 成稿后**必须**运行确定性门禁脚本校验：
  ```bash
  python3 skills/law-contract/scripts/contract_ops_gate.py --mode renewal <报告Markdown路径>
  ```
