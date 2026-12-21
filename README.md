# DSH Legal Suite（法律工作台）

面向执业律师与企业法务的 DeepSeek Harness（DSH）法律套件（`@dsh-for-law/legal-suite`）。以**单根 npm 包 + 模块化 Cordis 插件 + 7 大随包技能体系 + 确定性校验脚本与双格式模板库**的形式分发，覆盖中国大陆民商事／刑事／合同／合规／文书起草／法律检索，以及独立隔离的涉外与跨境法律实务板块。

> **兼容性声明**：当前版本严格匹配 **DSH `0.3.0-rc.2`**（含随包子模块 `dsh-rm2trash 0.3.0`；独立运行或构建需 Node.js `^24.22.3 || >=26.13.1`）。升级 DSH 前请先确认套件兼容声明，不要豁免版本检查。

## 核心能力全景

- **7 大随包注册技能入口**（按需渐进加载，不污染启动上下文）：覆盖咨询与争点拆解、合同审查与对比、普通／要素式文书与法律意见书、企业合规与财税／数据／开源／Web3、中国法检索与专利评估、独立涉外与跨境法务（EU GDPR / 美英普通法 / 制裁 / 海外 IP / 跨境并购尽调），以及共用工作台任务（金额测算、诉讼可视化、长截图证据 PDF、Word 法律版式导出、红队核验等）。详见 [技能目录与试用指南](skills/README.md)。
- **工程化确定性底座**：全库已内置 **59 个零依赖 Python 3.9+ 校验／核算／批处理脚本**（如税务 2026 裁量 66 事项引擎、海外 9 国商标期限批量监控、GDPR 72h 泄露与 DPIA 判定、制裁变体与误报清洗、多合同矩阵导出、尽调数据室评分、Word 法律版式 `legal_docx.py` 等）与 **131 套 Word 模板**（91 `.docx` + 40 `.doc`），由 `validate_skill_tree.py` 统一门禁校验（1,286+ 相对链接全量通过）。
- **原生法律业务面板与工具**：内置单份 DOCX 合同审查与 Word 原生修订导出面板、DOCX 合同版本并排对比面板、右侧「参考资料」出处卡片、官方优先＋自动离线回退的中国法规检索（`law_lookup`）、离婚案件受理费与保全费估算（`law_court_fees`）、以及「优化提问」。
- **桌面级安全与本地优先**：默认启用系统回收站替代直接删除（`vendor/dsh-rm2trash`）、独立无痕 Chrome 浏览器自动化（Playwright MCP）、本地 SenseVoice 语音识别、关闭 DeepSeek 账号登录与会话日志上传。
- **开箱即用安装包**：提供 macOS（Apple Silicon `.dmg`）与 Windows（x64 `.exe`）每日 CI 校验的桌面整合安装包，以及适用于已有 DSH 的标准 `.tgz` 离线包。详见 [安装、分发与 CI 构建指南](docs/distribution.md)。

## 仓库目录结构

本项目只维护根目录唯一 `package.json`：所有内部插件通过子路径导出（如 `@dsh-for-law/legal-suite/plugins/research`），技能随包分发，不依赖使用者项目的 `.agents/skills`。`optional-connectors/` 中的上游商业数据插件为独立可选 Git 子模块，不随套件安装或启用。

```text
dsh-for-law/
├── package.json                 # 唯一包清单、子路径 exports、files 分发边界与 bundle 声明
├── cordis.patch.yml             # 套件自带插件、预设与权限默认值的装载清单
├── .github/workflows/           # 每日桌面整合安装包（macOS .dmg / Windows .exe）CI
├── scripts/installer/           # macOS / Windows 整合打包与上游版本校验脚本
├── vendor/dsh-rm2trash/         # 固定 Git 子模块：受限删除与系统回收站后端
├── optional-connectors/         # 可选商业数据连接器子模块（默认不安装、不启用）
├── corpus/                      # 随包中国大陆初始法规语料及来源说明
├── locale/                      # bundle 中英文显示信息
├── plugins/                     # 16 个 Cordis 逻辑子模块（无独立 package.json）
│   ├── branding/                # 侧栏品牌（法律工作台）、合同审查/对比与参考资料右侧面板
│   ├── legal-assistant/         # 法律工作台 Agent 预设与系统提示词模板（AGENTS/TOOLS 等）
│   ├── skills/                  # 随包 7 大技能入口的 bundled skill provider
│   ├── contracts/               # 单份 DOCX 合同审查、修订导出与版本对比引擎
│   ├── documents/               # 规章制度读取与引句校验、文书导出支持
│   ├── research/                # 官方优先＋离线回退的中国法规检索（law_lookup）
│   ├── consultation/            # 离婚诉讼费与保全费本地测算（law_court_fees）
│   ├── sources/                 # 本轮公开出处登记与右侧参考资料投影
│   ├── safe-trash/              # 法律预设工具执行白名单与受限删除封装
│   ├── browser/                 # 独立 Chrome Playwright MCP 浏览器自动化
│   ├── prompt-optimize/         # 输入区「优化提问」受保护独立调用
│   ├── auto-update/             # 固定 SHA Git 安装模式下的 Release 自动更新器
│   └── core/ common/ matters/ deadlines/
├── skills/                      # 7 个注册入口 + 共用任务库（随包分发）
│   ├── law-consultation/        # 法律咨询、婚姻家事、劳动裁员、证据保全、民商事与刑辩
│   ├── law-contract/            # 单份审查、版本对比、模板、补充协议、续约追踪与 AI 供应商审查
│   ├── law-drafting/            # 普通／要素式文书起草、软著登记与正式法律意见书
│   ├── law-compliance/          # 制度审查、数据合规、DSAR、财税与税务裁量、开源与 Web3 合规
│   ├── law-research/            # 法条、案例、类案比对、专利挖掘评估与离线法条库架构
│   ├── law-cross-border/        # 涉外与跨境独立板块（EU GDPR、美英普通法、制裁、海外 IP、跨境并购）
│   ├── law-workbench-tasks/     # 共用工作台任务入口
│   └── tasks/                   # 共用任务参考、双格式模板、legal_docx 与技能导入校验门禁
├── docs/                        # 架构约定、安装分发与隐私边界文档
└── .local/                      # 本机运行数据占位，默认不提交、不打包
```

## 快速开始与安装

- **桌面端新用户（推荐）**：从 [GitHub Releases](https://github.com/realTaki/dsh-for-law/releases) 下载对应平台的桌面整合安装包（macOS `.dmg` 或 Windows `.exe`），安装后自动将法律套件预装到默认 `desktop` profile。
- **已有 DSH 用户**：从 Releases 下载校验过的 `dsh-for-law-legal-suite-*.tgz`（核对 `SHA256SUMS.txt`），在 DSH「插件 → 添加插件」中选择本地 `.tgz` 绝对路径。不要使用 GitHub 自动生成的 **Source code** 归档。
- **本地开发与测试**：使用独立的 `law` profile 测试开发版，**不要在 `desktop` profile 中直接安装开发版**。检出仓库后先初始化回收子模块并验证：

```sh
git submodule update --init --checkout -- vendor/dsh-rm2trash
node scripts/verify-rm2trash.mjs --check
"/Applications/DeepSeek Harness.app/Contents/Resources/runtime/cli/bin/dsh" --profile law --host 127.0.0.1 --port 0
```

完整打包、签名、私有仓库更新与迁移约定见 [安装、分发与 CI 构建指南](docs/distribution.md)。

## 技能体系与自然语言使用

法律工作台注册 **7 个技能入口**：[`law-consultation`](skills/law-consultation/SKILL.md)、[`law-contract`](skills/law-contract/SKILL.md)、[`law-drafting`](skills/law-drafting/SKILL.md)、[`law-compliance`](skills/law-compliance/SKILL.md)、[`law-research`](skills/law-research/SKILL.md)、[`law-cross-border`](skills/law-cross-border/SKILL.md)、[`law-workbench-tasks`](skills/law-workbench-tasks/SKILL.md)。旧专项斜杠命令已全部退出注册；在「法律工作台」新会话中直接用自然语言说明任务和目标即可自动路由，详细分支与试用提问见 [技能目录与迁移表](skills/README.md)。

### 涉外与跨境法务独立板块（`law-cross-border`）

为兼顾国内律师的通用高频需求与涉外律师的深度专业需求，涉外能力以独立入口 `law-cross-border` 隔离挂载，内含前置法域门禁、5 大业务分支、15 套中英双语 `.md`/`.docx` 模板与 10 个确定性校验／批处理脚本：

- **合规与隐私**：欧盟 GDPR 四件套（72 小时泄露应急 + 隐私声明 + Cookie 政策 + DPIA / Art. 36）、美国 CCPA/CPRA 与 HIPAA/BAA、全球十大权威源制裁与出口管制筛查（含 Mode A/B 变体与 Stage 2.5 误报清洗）。
- **涉外合同**：科技与 SaaS 合同谈判五级策略矩阵、跨法域单向 NDA 红线审查、多合同批量矩阵提取（Tabular Review）、供应商协议齐套与自动续约监控、海外网站与 SaaS 服务条款（ToS）。
- **海外知识产权**：海外商标布局、9 国续展／美国宣誓与异议期限批量监控、专利 FTO 侵权风险分析。
- **涉外争议与出海投融资**：英美普通法 Relativity 证言取证质询（Bates 双号取小提取与提纲校验）、美英传票实务、跨境投融资／并购尽调数据室审计（SAFE / Series A / M&A 标准化就绪度评分）。
- **域外查明与外发质控**：域外法查明六步法（L1–L4 法源层级）、普通法成文法精读拆解、以及涉外法律交付件红队对抗核验。

### 技能迁入与质量门禁

新增或迁入外部法律技能统一遵循 [外部技能导入与适配规范](skills/tasks/skill-management/import-skill.md)，强制执行三项工程标准：① **细节与踩坑点无损保留**（强传染性 `AGPL-3.0`/`GPL` 来源须独立重写）；② **`.md` + `.docx` 双格式模板配齐**（支持 `legal_docx.py` 法律版式合成与 OOXML 验收）；③ **确定性 Python 脚本优先于自然语言手算**。每次改动均通过全库门禁验证：

```sh
python3 skills/tasks/skill-management/scripts/validate_skill_tree.py
```

## 核心内置工作台功能

### 法律助手预设与界面精简

安装整包即注册 **法律工作台**（`legal-workbench`）预设并设为新会话默认值；开启 `law-branding` 后切换左上角「法律工作台」品牌、隐藏新建会话模式下拉菜单、精简右上角「…」与左侧「更多」菜单及诊断「轨迹」视图，并关闭右侧栏「新建终端」（保留文件、文档预览、合同审查／对比与参考资料面板）。

[法律助手提示词模板](plugins/legal-assistant/templates/) 随包通过 `law-templates` 注入，不向用户项目写入 `AGENTS.md`，不依赖 Alpha 账号。发送按钮旁的「优化提问」仅在点击时使用已配置模型改写当前草稿，不读取附件或工具调用过程，详见 [数据使用说明](docs/privacy.md#优化提问)。

### 单份合同审查与版本对比（DOCX）

- **单份审查（`contract_read` + `contract_review_publish`）**：支持 8 MiB 内 DOCX（≤600 非空段落、18 万字符），程序自动标记日期、大小写金额、主体占位与争议解决冲突线索；在右侧审查面板逐条「采纳」后，仅将选中项导出为新的 `合同修订稿-*.docx`（Word 原生插入／删除修订），绝不覆盖原件。
- **版本对比（`contract_diff`）**：在 Host 本地比对原版 A 与修订版 B 的段落与表格单元格差异，在右侧并排核对，不联网、不改原件。
- **规章制度审查（`policy_review_read` + `policy_review_report`）**：分页读取 8 MiB 内员工手册／制度 DOCX，校验每项引句确在指定段落后输出完整整改报告。

> **隐私提示**：上述解析均在本地 Host 执行，但返回的文本节选会进入会话记录并发送给当前模型服务；处理高度敏感合同或制度前请先脱敏或确认允许使用当前模型路由。

### 中国大陆法规检索（`law_lookup`）与费用测算

- **官方优先＋自动离线回退**：`law_lookup` 仅向[国家法律法规数据库](https://flk.npc.gov.cn/)发送公开法规标题词，下载官方 DOCX 正文并缓存至当前 profile 的 `cache/dsh-for-law/official-laws-v1`（不传案情）；断网或无匹配时自动回退至历史官方缓存与随包初始语料（来源见 [语料说明](corpus/PROVENANCE.md)）。
- **右侧参考资料面板**：正文 `[1]`、`[2]` 编号点击即打开右侧出处卡片，明确区分官方原文、离线副本与仅见摘要。
- **离婚诉讼费用估算（`law_court_fees`）**：本地测算中国大陆离婚案件受理费与可选保全申请费区间，不代替法院核定。

### 对话与成果交付原则

简单问答、风险摘要、紧急时限与确认事项留在对话区；完整文书、长报告、审查台账与矩阵默认落盘为独立文件（Markdown、Word 或 Excel），以右侧文件卡只读预览或调用本机应用打开，修订稿使用新文件名不覆盖原件。

## 安全、隐私与运行边界

### 安全移除文件（系统回收站）

法律套件随包启用 `vendor/dsh-rm2trash`，将 `law_trash_file`、受限 `bash` 的普通 `rm` 以及 Host 原生 `ctx.fs.deleteFile` / `moveFile` 源文件清理统一导向系统回收站（macOS 进入废纸篓可「放回原处」；Windows 回收待实机验收默认禁用；Linux 暂不支持）。仅当用户明确要求永久删除指定普通文件时，方可使用 `rm --permanent -- 路径 [路径…]`；不启动真实 shell，不展开通配符，不删目录或清空回收站，回收失败不会自动回退为永久删除。

### 独立浏览器、语音输入与桌面控制

- **浏览器操作（Playwright MCP）**：随 `.tgz` 或完整子模块安装自动部署固定版本 Playwright MCP，调用时打开独立 Chrome 窗口（不读取日常 Chrome 登录态），遇到登录／验证码／双重验证由用户在窗口自行处理，不索取凭据；提交或外发须另获授权。
- **语音输入**：默认绑定 **SenseVoice 本地识别**，不加载云端识别服务；远程连接时 Host 并非录音设备，敏感材料前请核实当前识别服务确为本地。
- **自动电脑操作（Computer Use）**：沿用 DSH 原生能力，普通「法律工作台」会话不开放桌面控制；确需操作桌面应用请按官方指引使用 PTC 会话。

### 本地账号与日志策略

套件默认关闭 DeepSeek 账号登录服务与账号页（不影响 Codex Pi、API Key 等其他模型线路），并默认关闭随官方 API 上传 Session Log。

### 会话权限：默认完全权限

权限默认值写在 [`cordis.patch.yml`](cordis.patch.yml#L32-L42) 中：在无更高优先级覆盖时，安装并启用套件的 profile 新会话自动使用「完全权限」，并隐藏输入区权限选择框与实验性「自动审查」。此设置适用于整个 profile，工具可在系统用户权限范围内访问文件，详见 [数据与隐私边界](docs/privacy.md)。

### 法律套件自动更新

桌面整合包与手动 `.tgz` 安装请通过新版安装包更新；「法律套件自动更新」（`law-auto-update`）仅适用于支持递归检出子模块的固定 SHA Git 安装，可在「插件 → 法律套件」详情中关闭。详见 [自动更新说明](docs/distribution.md#自动更新法律套件)。

## 可选商业数据连接器与飞书

### 可选数据插件（默认不装、不启用）

| 插件 | 上游与锁定版本 | DSH 安装包 |
| --- | --- | --- |
| 华宇元典法律数据 | [元典官方仓库](https://github.com/yuandian-ailaw/yuandian_dsh_plugin) · `v0.1.10` | `huayu-yuandian-legal-data@0.1.10` |
| 企查查法律数据 | [DSH 插件上游仓库](https://github.com/duhu2000/qcc-mcp-legal-oauth) · `v0.1.5` | `qcc-dsh-mcp-legal-oauth@0.1.5` |

根套件不安装、加载或分发这两个插件（当前锁定版本的兼容声明尚未覆盖 DSH `0.3.0-rc.2`，请勿豁免版本检查）。维护者可按需通过 `git submodule update --init -- optional-connectors/yuandian`（或 `qcc-legal`）检出源码查阅。

### 飞书接入（单独安装与授权）

法律套件不预装或默认启用飞书；如需对接飞书文档、多维表格、日历、任务或消息，请按官方指引单独验证并授权 [`@deepseek-ai/dsh-feishu@0.3.0-rc.2`](https://www.npmjs.com/package/@deepseek-ai/dsh-feishu/v/0.3.0-rc.2)。

## 延伸文档

- [架构约定](docs/architecture.md)：单根包设计、16 个逻辑插件职责、技能加载机制与回收后端细节
- [安装、分发与 CI 构建](docs/distribution.md)：`.tgz`／Git／桌面整合包构建、子模块校验与发布检查清单
- [数据与隐私边界](docs/privacy.md)：案件材料隔离、回收站、本地语音与优化提问的数据流说明
- [技能目录与自然语言试用](skills/README.md)：7 大入口完整分支清单、旧斜杠命令迁移表与 AlphaLaw 映射
