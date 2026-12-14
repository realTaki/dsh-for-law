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
| `safe-trash` / `rm2trash` | 法律预设的工具执行白名单、受限 `rm`，以及接管 DSH 文件移除的系统回收后端 |
| `prompt-optimize` | 为输入区「优化提问」提供受保护的独立模型调用；只取近期问答正文，不创建会话轮次或执行工具 |
| `auto-update` | Host 上的可选 Git 安装更新器；把稳定 Release 解析为固定提交，以可检出子模块的方式委托 DSH 更新 |

共享逻辑放 `core`；不要让其他插件反向依赖具体业务插件。检索与期限计算等有副作用的能力必须明确区分“计算/检索”和“写入/提醒”。

## DSH 原生能力

- 依赖 Web / Desktop 内置的 `ui-cua` 配置，不重复插入 Computer Use 行或驱动，不改动用户选择。法律工作台不开放桌面控制。
- 语音输入显式指定 `defaultProvider: sensevoice-local`，不注册云端提供方。远程会话的「本地」指 DSH Host。
- 法律预设使用 `@deepseek-ai/dsh-tool-document`，由 `office` 技能激活 `document_render`、`document_convert` 和 `document_recalculate`。同步维护预设挂载和执行白名单。

## 文件移除：受限命令与 Host 回收后端

- `ctx.tools.guard()` 核对本次调度实际选中的 `exec.definition`，不按 Agent 和名称重新查找。预设内 `bash` 只解析单条字面 `rm`，不执行 shell。它和 `law_trash_file` 都须匹配本预设注册的工具实例；即使同名的通用工具出现，也不放行。PTY、委派、`apply_patch` 和未审核的 MCP 仍拒绝。新增工具须审查其文件副作用。
- `law_trash_file` 和普通 `rm` 走 `ctx.fs.deleteFile`，校验原始工作区、文件身份及版本。只有用户明确要求永久删除指定普通文件时，法律提示才允许受限 `bash` 使用 `rm --permanent -- 路径 [路径…]`，不另弹确认，也不允许其他选项、删除目录或清空回收站。上游适配器解析参数并校验目标；工具 guard 的实例检查不变。
- 套件直接使用固定 Git 子模块 `vendor/dsh-rm2trash` 的受限命令和 Host 后端。该后端在 DSH `0.3.0-rc.2` 的共享文件操作内部接口接入回收，覆盖 `deleteFile` 和 `moveFile` 的源文件清理，保留原生版本检查和锁。原生移动先发布目标，再回收源文件，不是原子操作。原生服务按 DSH 解析到的真实路径检查；命令入口还拒绝穿过链接。
- macOS 固定调用 Foundation 系统废纸篓；Windows 桥接默认关闭，仅 `DSH_RM2TRASH_WINDOWS_TEST=1` 可供隔离开发验证。仅收到系统回执且原路径不存在才算回收成功。回收失败时不改为永久删除，未确认结果不自动重试。
- 这不是进程沙箱或备份。并发改名仍有竞争窗口；其他预设的通用终端、手动终端、可信 Host 插件的原始 Node API、覆盖及内部临时文件清理不在保护范围内。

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
