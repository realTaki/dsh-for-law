# 架构约定

## 一个分发包，多个逻辑插件

根目录是一个完整 npm 包。Cordis Loader 允许直接引用包子路径，因此每个内部插件只需要：

- `plugins/<id>/index.js`：实现 `apply(ctx, config)` 或导出 Service 类。
- 按需添加同目录的 `client.js`、资源或测试。
- 不添加独立 `package.json`、`node_modules` 或 `cordis.patch.yml`。

根 `package.json` 的 `./plugins/*` 导出规则配合 Loader 行中的 `@dsh-for-law/legal-suite/plugins/<id>` 加载模块。

## 职责边界

| 模块 | 职责 |
|---|---|
| `core` | 共享类型、案件数据结构、数据目录、权限与审计约定 |
| `research` | 法律检索、法条定位、引用核验 |
| `sources` | 法律预设登记本轮引用；投影从持久工具结果恢复资料集，`branding` 注册右侧资料页 |
| `matters` | 案件 intake、事实时间线、证据索引 |
| `documents` | 法律文书生成、比对、导出 |
| `contracts` | 合同条款识别、风险提示、修改建议 |
| `deadlines` | 法定期限计算、日历冲突与提醒 |
| `skills` | 将包内 `skills/` 注册为 DSH skills |
| `safe-trash` | 法律预设的工具执行白名单；一份文件、一张真实确认卡、一次本机回收，无永久删除后备路径 |
| `prompt-optimize` | 为输入区「优化提问」提供受保护的独立模型调用；只取近期问答正文，不创建会话轮次或执行工具 |
| `auto-update` | Host 上的可选更新器；从本仓库的稳定 Release 解析固定提交并委托 DSH 更新整套 |

共享逻辑放 `core`；不要让其他插件反向依赖具体业务插件。检索与期限计算等有副作用的能力必须明确区分“计算/检索”和“写入/提醒”。

## 文件移除：法律预设专用

- `ctx.tools.guard()` 在分派前对新法律会话执行精确工具白名单，不是 `rm` 别名。预设不装 shell、PTY、委派工具，禁用 `apply_patch`；新加的通用 MCP 工具即使出现在声明里也不能执行。新增法律工具须审查其文件副作用并显式加入白名单。浏览器只接受本预设固定网关登记的操作，不接受同名全局工具代替。
- `law_trash_file` 以不可随会话切换的原始工作目录为边界，不纳入额外可写目录。只接受普通单链接文件，拒绝特殊路径、链接和越界；确认前后核对路径及文件身份。确认使用 `userQuestions.ask` 的阻塞式审批卡，不接受模型参数、普通聊天或自由文本作为许可。
- macOS 固定调用 Foundation `FileManager.trashItem`；Windows 固定调用校验过的本机桥接脚本，以 `IFileOperation` 请求回收，并在原生回调中拒绝非回收操作。两端须收到原生成功回执且原路径不存在才报成功。超时、取消及未确认结果不重试、无永久删除后备。Windows 默认拒绝移动；待实机验收，仅可在隔离开发 Host 上通过 `DSH_LAW_WINDOWS_RECYCLE_TEST=1` 对一次性样本启用桥接。Windows 受 PowerShell 执行策略和系统回收站能力约束，不绕过。
- 此能力不是进程沙箱、文件存档或针对本机并发改名的强隔离。原生路径操作前后仍存在小的竞争窗口；管理员装载的任意插件、手动终端或其他预设不是此白名单的保护对象。发布前用一次性样本验证还原和回收禁用等失败场景，特别是 Windows。

## 技能随包分发

`skills/<kebab-case-name>/SKILL.md` 使用标准 YAML frontmatter，至少包含 `name` 与 `description`。技能名统一使用 `law-` 前缀，降低与其他技能重名的概率。

`plugins/skills` 实现一个 bundled skill provider：

1. 通过 `import.meta.url` 定位根包内的 `skills/`，不依赖当前工作目录。
2. 只扫描一层子目录，读取每个目录的 `SKILL.md`。
3. 使用 bundled rank（600）向 `ctx.skills.registerProvider()` 注册。
4. 返回技能目录作为 `resourceBase`，使 `references/` 等相对资源可定位。
5. 按需读取正文，不在启动时把所有技能注入系统提示。

该插件声明 `inject = ['skills']`。模型可见性还取决于使用者的基础配置是否挂载了 `@deepseek-ai/dsh-tool-skill`；标准 DSH 配置已经具备技能消费链路。

不要把技能只放在 `.agents/skills`：那个目录是项目扫描根，不是 bundle 分发机制。

## 配置与数据

- 可公开配置进各插件的 `Config` schema，由根 patch 的 `config` 提供默认值。
- 凭证不进仓库、不进 patch、不进技能文件。
- 案件数据默认位于使用者明确选择的数据根目录；仓库 `.local/cases` 只是本机开发占位。
- 任何写入律师工作成果的操作都应可预览、可撤销，并记录来源与时间。
