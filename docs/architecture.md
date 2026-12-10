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
| `auto-update` | Host 上的可选更新器；从本仓库的稳定 Release 解析固定提交并委托 DSH 更新整套 |

共享逻辑放 `core`；不要让其他插件反向依赖具体业务插件。检索与期限计算等有副作用的能力必须明确区分“计算/检索”和“写入/提醒”。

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
