# 架构约定

## 一个分发包，多个逻辑插件

根目录是一个完整 npm 包（`@dsh-for-law/legal-suite`）。Cordis Loader 允许直接引用包子路径，因此每个内部插件只需要：

- `plugins/<id>/index.js`：实现 `apply(ctx, config)` 或导出 Service 类。
- 按需添加同目录的 `client.js`、提示词模板、资源或测试。
- 不添加独立 `package.json`、`node_modules` 或 `cordis.patch.yml`。

根 `package.json` 的 `./plugins/*` 导出规则配合 `cordis.patch.yml` 中的 `@dsh-for-law/legal-suite/plugins/<id>` 加载模块。

## 模块职责边界

| 模块 | 职责 |
| --- | --- |
| `core` / `common` | 共享类型、案件数据结构、数据目录、公共工具、权限与审计约定 |
| `branding` | 侧栏「法律工作台」品牌、界面精简，以及右侧合同审查、合同对比与参考资料面板 |
| `legal-assistant` | 注册 `legal-workbench` Agent 预设与 `law-templates` 系统提示词（`AGENTS.md` / `TOOLS.md` 等） |
| `skills` | Bundled skill provider，将包内 7 大技能入口注册到 `ctx.skills` |
| `research` | 官方优先＋自动离线回退的中国法规检索（`law_lookup`）、法条定位与引用核验 |
| `sources` | 登记本轮实际引用的公开资料，从持久工具结果恢复右侧「参考资料」卡片投影 |
| `consultation` | 咨询辅助与本地费用测算（`law_court_fees` 离婚诉讼费及保全费估算） |
| `contracts` | 单份 DOCX 合同读取、线索初筛、审查面板发布、原生修订导出与双版本比对（`contract_diff`） |
| `documents` | 规章制度 DOCX 分页读取（`policy_review_read`）、引句核验报告（`policy_review_report`）及文书导出支持 |
| `matters` | 案件 intake、事实时间线、证据索引约定 |
| `deadlines` | 法定期限计算、日历冲突与提醒约定 |
| `browser` | 独立 Chrome 窗口的 Playwright MCP 浏览器自动化封装 |
| `safe-trash` / `vendor/dsh-rm2trash` | 法律预设的工具执行白名单、受限 `rm`，以及接管 DSH Host 文件移除的系统回收后端 |
| `prompt-optimize` | 为输入区「优化提问」提供受保护的独立模型调用；只取近期问答正文，不创建会话轮次或执行工具 |
| `auto-update` | Host 上的可选 Git 安装更新器；将稳定 Release 解析为固定 SHA 并委托 DSH 更新 |

共享逻辑统一沉淀在 `core` / `common`；禁止其他插件反向依赖具体业务插件。检索与期限计算等能力必须严格区分“只读计算／检索”与“写入／外发”动作。

## DSH 原生能力协同

- **Computer Use**：依赖 Web / Desktop 内置的 `ui-cua` 配置，不重复挂载驱动，不改动用户选择。普通「法律工作台」不开放桌面控制。
- **语音输入**：显式指定 `defaultProvider: sensevoice-local`，不注册云端提供方。远程会话的「本地」指 DSH Host。
- **Office 文档工具**：法律预设使用 `@deepseek-ai/dsh-tool-document`，由 `office` 技能激活 `document_render`、`document_convert` 和 `document_recalculate`，并同步维护预设挂载与执行白名单。

## 文件移除：受限命令与 Host 回收后端

- `ctx.tools.guard()` 核对本次调度实际选中的 `exec.definition`，不按 Agent 和名称重新查找。预设内 `bash` 只解析单条字面 `rm`，不执行真实 shell。它和 `law_trash_file` 都须匹配本预设注册的工具实例；即使同名通用工具出现也不放行。PTY、委派、`apply_patch` 和未审核 MCP 一律拒绝。
- `law_trash_file` 和普通 `rm` 走 `ctx.fs.deleteFile`，校验原始工作区、文件身份及版本。只有用户明确要求永久删除指定普通文件时，才允许受限 `bash` 使用 `rm --permanent -- 路径 [路径…]`，不另弹确认，不允许其他选项、删除目录或清空回收站。
- 套件直接使用固定 Git 子模块 `vendor/dsh-rm2trash` 的受限命令和 Host 后端，在 DSH `0.3.0-rc.2` 共享文件接口接入回收，覆盖 `deleteFile` 和 `moveFile` 的源文件清理并保留原生版本检查与锁（移动先发布目标再回收源文件，非原子操作）。
- macOS 固定调用 Foundation 系统废纸篓；Windows 桥接默认关闭，仅 `DSH_RM2TRASH_WINDOWS_TEST=1` 可供隔离开发验证。仅收到系统回执且原路径不存在才算回收成功；失败时不改永久删除，结果不明不自动重试。
- 该机制并非系统级进程沙箱或备份，其他预设的通用终端、手动操作、插件直接调用 Node 原生 FS API 与覆盖写入不在其保护范围内。

## 7 大随包技能体系与工程门禁

`skills/<kebab-case-name>/SKILL.md` 使用标准 YAML frontmatter（至少包含 `name` 与 `description`），技能名统一使用 `law-` 前缀。当前套件注册 **7 个入口**（6 个通用＋中国法板块 + 1 个独立隔离的涉外法板块 `law-cross-border`），分支（`branches/`）、参考指南（`references/`）、交付模板（`templates/`）、确定性脚本（`scripts/`）及共用任务库（`skills/tasks/`）均不单独注册，由入口按需渐进加载。

`plugins/skills` 实现 bundled skill provider：

1. 通过 `import.meta.url` 定位根包内的 `skills/`，不依赖当前工作目录。
2. 只扫描一层子目录，读取每个注册目录的 `SKILL.md`（子目录内严禁出现多余的 `SKILL.md`）。
3. 使用 bundled rank（600）向 `ctx.skills.registerProvider()` 注册。
4. 返回技能目录作为 `resourceBase`，入口相对 `skills/` 定位，正文 Markdown 链接按所在源文件目录解析。
5. 按需读取正文，不在启动时将全部技能注入系统提示词。

### 技能资产三大工程标准

所有迁入与新增技能均遵循 [外部技能导入与适配规范](../skills/tasks/skill-management/import-skill.md) 并受 `skills/tasks/skill-management/scripts/validate_skill_tree.py` 自动门禁约束：

1. **细节与踩坑无损保留**：保留完整法定阈值、例外规则与高频失误；强传染性开源协议（如 `AGPL-3.0`/`GPL`）来源须独立重写。
2. **双格式交付模板**：模板统一配齐可编辑 `.md` 与法律版式 `.docx`（优先 Plan A 官方原版，否则经 `legal_docx.py` 合成并通过 OOXML 检查）。
3. **确定性校验与批处理脚本**：期限计算、税额／赔偿／裁量测算、引注与占位符扫描、多合同矩阵导出等均采用 Python 3.9+ 零依赖脚本执行，防止 LLM 手算与格式漂移；每个脚本均纳入全库语法校验与样例实测。

不要把技能只放在 `.agents/skills`：那个目录是项目扫描根，不是 bundle 分发机制。

## 配置与数据

- 可公开配置进入各插件的 `Config` schema，由根 `cordis.patch.yml` 提供默认值。
- 凭证、令牌与真实客户材料不进仓库、不进 patch、不进技能文件。
- 案件数据默认位于使用者明确选择的数据根目录；仓库 `.local/cases` 只是本机开发占位。
- 任何写入律师工作成果的操作都应可预览、可撤销，并记录来源与时间。
