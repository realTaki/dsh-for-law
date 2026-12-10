# Legal Suite 目录约定

本项目只维护一个可安装的 npm 包：根目录的 `package.json`。内部业务插件是根包的子路径模块，侧栏品牌插件使用根包入口，技能是根包携带的资源。`optional-connectors/` 里的上游插件是单独安装的 Git 子模块，不是根包的依赖或 pnpm workspace 成员。

```text
dsh-for-law/
├── package.json                 # 唯一包清单、exports、files、bundle 声明
├── cordis.patch.yml             # 套件自带插件与预设的装载清单
├── optional-connectors/         # 上游 Git 子模块，不随套件安装或启用
├── README.md
├── locale/                      # bundle 显示信息，按需添加 zh.json / en.json
├── plugins/                     # 每个子目录是一个 Cordis 插件，不是独立包
│   ├── core/index.js
│   ├── research/index.js
│   ├── consultation/index.js
│   ├── matters/index.js
│   ├── documents/index.js
│   ├── contracts/index.js
│   ├── deadlines/index.js
│   └── skills/index.js          # 把 skills/ 注册到 ctx.skills 的引导插件
├── skills/                      # 随包分发，不依赖使用者 repo 的 .agents/skills
│   ├── law-consultation/        # 法律咨询及婚姻家事
│   ├── law-contract/            # 单份审查、版本对比、模板和补充协议
│   ├── law-drafting/            # 普通／要素式文书、正式法律意见书
│   ├── law-compliance/          # 企业制度、员工手册
│   ├── law-research/            # 法条、案例、类案、数据源与资料检索
│   ├── law-workbench-tasks/     # 金额测算、记录整理、事实与引用核验
│   └── tasks/                   # 共用任务资料，不另注册技能
├── docs/                        # 架构、安装、隐私文档
└── .local/                      # 本机运行数据，默认不提交、不打包
    └── cases/
```

## 核心规则

1. **只保留根 `package.json`。** `plugins/*` 与 `skills/*` 内不再放 `package.json`。
2. **插件通过子路径导出。** 例如 `@dsh-for-law/legal-suite/plugins/research` 映射到 `plugins/research/index.js`。
3. **根 patch 声明套件自带插件和所需的 DSH 内置插件。** 新增套件内部插件时同步更新导出规则和 patch；可选的第三方数据插件不加进根 patch。
4. **技能由 `plugins/skills` 注册。** 只把六个 `SKILL.md` 注册为入口，分支、工作流、参考资料和共用任务指南不单独注册。运行时 `resourceBase` 指向随包的 `skills/` 根目录；按 `skills/` 相对路径定位入口资源，跟读 Markdown 链接时则以包含该链接的源文件所在目录为基准。不依赖使用者项目里的 `.agents/skills`。
5. **`files` 是分发边界。** Git 安装与 npm 发布都按它确定包内容；新增运行时目录必须同步更新。
6. **真实案件材料不放包内。** 运行数据写入使用者的 `.local/cases` 或其他明确配置的数据目录，绝不写进插件安装目录。

## 当前状态

本机测试使用独立的 `law` profile，**不要在 `desktop` 的插件页安装这个开发版**。在 macOS 上可从终端启动已安装套件的测试配置：

```sh
"/Applications/DeepSeek Harness.app/Contents/Resources/runtime/cli/bin/dsh" --profile law --host 127.0.0.1 --port 0
```

首个可用模块是侧栏品牌插件。在 DSH 的「插件 → 添加插件」中安装套件包（开发时也可链接已装好依赖的仓库根目录），再到「法律套件」详情里，用同名的「法律套件」插件行（ID：`law-branding`）上的开关控制左上角品牌和新建会话页的模式菜单。开启后使用临时天平图标及「法律工作台」（英文为 Legal workbench），并隐藏模式菜单；关闭该行可恢复原有品牌和模式菜单，不改变套件配置的新会话默认预设。不改动系统应用图标。

## 法律套件自动更新

「法律套件自动更新」默认开启，仅对从 `realTaki/dsh-for-law` 的完整提交 SHA 安装的套件生效。它只自动安装本套件的较新 GitHub 稳定版，不逐次确认；可在「插件 → 法律套件」详情中关闭。[安装、迁移及发布约定](docs/distribution.md#自动更新法律套件)

## 浏览器操作

从 Git 或打包后的 `.tgz` 安装法律套件时，DSH 的包管理器会一起安装固定版本的 Playwright MCP，不需要另装 Node、npm 或 Chrome 扩展。本地源码目录若是用 `link:` 安装的开发链接，须先在仓库根目录安装依赖。

首次使用可在「法律工作台」里说「用浏览器打开 example.com，告诉我页面标题」。调用时会在运行 DSH 的机器上打开独立 Chrome 窗口，不读取日常 Chrome 的登录状态。需要登录时请直接在该窗口输入凭据，不要发到对话里；关闭独立浏览器后，下次需重新登录。助手读取的网页内容可能进入模型上下文和会话记录。套件不开放任意代码执行、文件上传和网页自注册的工具。

DSH 桌面右侧栏自带的浏览器是用于人工浏览的 Electron WebView，不是这里的 Playwright 控制目标。未安装 Chrome 时，套件不会自动下载浏览器。

## Computer Use 与语音输入（实验性）

- **Computer Use** 仅在 macOS Host 上启用。若需要 **PTC** 会话，可在「设置 → Agent 预设」暂时把新会话默认值切到 **PTC**，创建会话后切回「法律工作台」。按官方插件详情提示为 `DSH Computer Use.app` 授予辅助功能和屏幕录制权限，应用访问还需单独授权。普通「法律工作台」会话不会获得桌面控制工具。Computer Use 适合操作桌面应用或处理只能通过界面完成的任务；查看真实案卷或已登录窗口前，请确认允许助手读取哪些内容。
- **语音输入** 随套件启用。首次使用时点击输入区麦克风，按提示打开设置并选择「下载并准备」，录音时按系统提示授予麦克风访问权限。音频由 DSH Host 上的 SenseVoice 转写，不发送给模型；转写结果进入草稿，核对后再发送。远程连接时，转写发生在 Host，不一定是带麦克风的设备。
- **保留 Playwright**：网页检索、点击和表单操作仍用法律工作台的独立 Chrome。它不使用日常 Chrome 的登录状态，适合可重复的网页操作；Computer Use 则补足原生窗口操作，不能替代这套独立的网页流程。

套件直接加载两项官方能力的组件。独立的官方 bundle 开关只表示该 bundle 是否单独启用，不代表套件内组件的状态；请勿重复打开。首次准备模型或管理系统权限时，仍使用官方插件详情。

## 本地使用：关闭 DeepSeek 账号登录

套件关闭 DeepSeek 账号服务、设置里的账号页、侧栏登录/退出菜单以及依赖该账号的模型线路。左下角保留 DSH 原生「设置」按钮；其他模型线路（例如 Codex Pi 和 API Key）仍按自己的配置与认证方式运行。此配置不清除现有登录凭据，也不关闭本地 Web 访问保护；仅在安装并启用套件的 profile 生效。

## 会话日志上传默认关闭

套件默认不随 DeepSeek 官方模型 API 请求上传 Session Log，并隐藏「设置 → 通用」中的对应开关。此项不影响本地会话保存，也不改动独立的反馈遥测设置。已有 profile 的高优先级配置仍可覆盖上传默认值。

## 会话权限：默认完全权限

权限默认值写在随包分发的 [`cordis.patch.yml`](cordis.patch.yml#L32-L42) 中。任何兼容的 DSH profile 在安装并启用此版本法律套件后，只要没有更高优先级的权限覆盖，新会话就自动使用「完全权限」，无需手动选择，也不需要另装桌面权限 bundle。这个默认值适用于整个 profile，不限于「法律工作台」。工具可在系统用户权限范围内访问工作区以外的文件，DSH 不弹出权限审批。

套件本身不载入实验性的「自动审查」，并关闭输入区的权限选择框（同时隐藏设置中的权限项和 `/permission` 的交互式选单）；这项权限配置不影响 Agent 预设选择框。此设置不改写会话历史；若保存为「自动审查」的旧会话因其集成未启用而无法恢复，可新建会话继续，或临时恢复启用自动审查的原配置后再打开旧会话。

## 精简「更多」菜单

启用 `law-branding` 时，套件隐藏会话标题右上角的「…」按钮，保留旁边的右侧栏开关，不影响其他位置的右键菜单。此项仅隐藏入口，不禁用日志导出、反馈或在应用中打开的底层能力。升级 DSH 后需复查此处样式，因为这个按钮尚无独立的公开扩展点。

套件关闭内置 `entry-customization` 模块，移除左侧导航下方的「更多」以及同模块提供的「更多会话视图」和「更多工具」菜单。三个菜单里的「浏览更多插件」和「创建你的插件」入口随之移除；独立的「插件」页和「设置」仍保留。

套件还停用诊断用的「轨迹」视图及其临时工具结果检查器，不删除或改写已保存的会话记录。只剩「对话」视图时，标签栏也不再显示，可直接进入对话。

## 法律助手预设

套件关闭右侧栏的「新建终端」及其快捷入口，保留文件、文档预览和合同对比。法律助手用本会话获准的工具完成技术步骤，不要求律师运行命令；确需用户配合时，只请求必要的材料、专业确认或授权。

安装整包会注册 **法律工作台**（`legal-workbench`）Agent 预设，并将它设为新会话默认值。启用 `law-branding` 时，新建会话页隐藏模式下拉菜单；「设置 → Agent 预设」仍可更改默认模式。如果所在 profile 有优先级更高的默认预设配置（包括在设置里手动保存的选择），以该配置为准。已有会话的模式标签保留，已开始的会话不会被切换。`law` 是测试用 DSH profile 的名字，不是会话中的 Agent 预设名。

[法律助手模板](plugins/legal-assistant/templates/) 随包分发，由预设内的 `law-templates` 插件注册到 DSH 系统提示词。身份替换当前会话的默认身份，行为规则、工作区指引、工具说明和用户画像作为独立提示词区段追加。模板不需要 Alpha 账号，不会向项目写入 `AGENTS.md`、覆盖用户已有指令、保存用户画像，或自动接入第三方渠道和数据库。实际使用项目时，DSH 仍按正常规则加载该项目自己的工作区指令。

法律预设挂载 DSH 自带的结构化提问、网页搜索/抓取、文件、技能和 Office 工具；模型与网页提供方沿用所在 profile 的设置。现有法律业务工具包括法规检索、离婚诉讼费用测算、单份 DOCX 合同审查和 DOCX 合同版本比对。

## 技能入口与自然语言试用

法律工作台随包注册六个入口：[`law-consultation`](<skills/law-consultation/SKILL.md>)、[`law-contract`](<skills/law-contract/SKILL.md>)、[`law-drafting`](<skills/law-drafting/SKILL.md>)、[`law-compliance`](<skills/law-compliance/SKILL.md>)、[`law-research`](<skills/law-research/SKILL.md>)、[`law-workbench-tasks`](<skills/law-workbench-tasks/SKILL.md>)。旧专项的斜杠命令已不再由套件注册，且没有同名兼容别名；业务工具的名称和使用限制不变。见[旧命令迁移表与试用提问](<skills/README.md>)。

验证旧功能仍能被找到时，在 `law` profile 的「法律工作台」新会话中直接描述任务和所需成果，不输入技能名、斜杠命令或内部路径。起草可试：「帮我准备软件著作权登记材料。先列出源程序和说明书需要的准备事项，不要扫描项目或生成文件。」预期是加载[文书起草入口](<skills/law-drafting/SKILL.md>)，从[文书目录](<skills/law-drafting/CATALOG.md>)找到[软件著作权登记材料指南](<skills/law-drafting/documents/ordinary/ip-registration/software-copyright/GUIDE.md>)，而不是只给通用起草提纲。也可直接要求起草一份具体的「要素式劳动争议纠纷起诉状」，检查助手能区分目录已收录的文书类型与未随包提供的模板。

[文书起草分支](<skills/law-drafting/branches/document-drafting.md>)提供[普通文书与要素式文书索引](<skills/law-drafting/CATALOG.md>)和[通用起草与复核流程](<skills/law-drafting/workflow/COMMON.md>)。软件著作权登记材料指南覆盖源程序文档、说明书、界面截图和申请表字段草稿。随技能提供本地源程序脚本：先清点并锁定收录计划，确认后再生成 DOCX，读回复核源码、分页标记和页眉结构。脚本不验证 Word 实际分页，不依赖软著工坊插件；技能不调用外部文书服务，也不提供官方表式。正式法律意见书由 `law-drafting` 下的[法律意见书分支](<skills/law-drafting/branches/legal-opinion.md>)处理；普通咨询不默认起草正式意见书。

## 法律咨询

在 `law` profile 的「法律工作台」新会话直接提出具体问题，例如：「按中国大陆法律做一份初步咨询：婚后双方父母都出资买房，我想争取房屋归我。请比较补偿、还贷和证据三方面。」[法律咨询技能](skills/law-consultation/SKILL.md)先按用户目标拆争点，再按需启用[婚姻家事分支](<skills/law-consultation/branches/family.md>)、核验法源、比较可选方案。多争点使用[咨询报告模板](<skills/law-consultation/templates/consultation-report.md>)，关键依据绑定来源编号，区分已核事实、陈述、测算假设和待补材料。正式意见书草稿走 [法律意见书分支](<skills/law-drafting/branches/legal-opinion.md>)。

已知法规全称和条号时可用 `law_lookup` 精确回读，例如 `keyword: "中华人民共和国民法典", articles: [1079, 1087]`。离婚案件受理费与可选保全申请费用 `law_court_fees` 做本地估算；基础费未知时给区间，保全金额单填，不能用不明贷款余额或财产现值自动确定法院收费基数。估算不代替法院核定。

不依赖 Alpha 账号。案例沿用按授权接入的案例库、用户提供材料或可访问的法院公开原文；未找到可引用原文时注明检索边界。离线检索和本地费用测算不改变当前会话的模型路由。商库不默认接入，报告不自动导出。

## 右侧参考资料

带有已登记公开来源的答复，可点正文的 `[1]`、`[2]` 打开右侧「参考资料」并定位到同号卡片。每张卡显示标题、类别、可得的来源与日期，以及明确标注的原文节选或摘要；有可用网页链接时可点「查看原文」。有用但未引用的结果单独列出、不占编号。离线副本、仅见检索摘要和已读原文分别标注，均不等于核验了现行效力。

参考资料由法律工作台按本轮答案实际引用的资料整理，不自动收录所有搜索命中。短文和链接随工具记录保存，刷新后可以重开；不生成项目文件。右侧面板由 `law-branding` 提供，关闭该插件或使用不支持面板的客户端时，请用普通网页链接。

## 单份合同审查（DOCX）

在 `law` profile 的「法律工作台」新会话中指定一份 DOCX，例如：「审查 `采购合同.docx`，我方是供应商，议价较弱，重点看验收、回款和违约责任。」[单份合同审查分支](<skills/law-contract/branches/single-contract.md>)先确认立场、审查范围和原文处理权限，再用 `contract_read` 分页读取正文和表格，用 `contract_review_publish` 发布审查卡。日期、大小写人民币金额、主体占位和并列争议解决条款由程序标记为核对线索；法律判断、商业风险及谈判备选按立场分别分析。有具体法源争点时用公开名称和条号核验，不把合同文字送去搜索；官方原文、离线副本和未核验状态须区分。企业登记、资信和签约权限默认待核，不假定接入商用数据源。

1. 点答复下方的「打开合同审查」，在右侧按风险级别和类型筛选，展开位置和原文节选。可以选中节选发起追问；仅生成草稿，不自动发送。
2. 对可精确回写的建议逐条「采纳」或「撤销采纳」。确认页列出每项原文、替换或删除内容；有重叠时须撤销冲突项。采纳只影响面板选择，未导出选择不保证跨刷新保留。
3. 点击最终确认后，Host 仅导出选中项，为会话工作目录生成一份新的 `合同修订稿-*.docx`（Word 原生插入／删除修订），不会覆盖原件。导出用人机命令，不会作为模型工具运行。原件变化、定位重复、复杂格式/现有修订、受保护文件或环境不能完整隔离写入时，拒绝相关回写或导出。导出后如需撤销，到 Word 中拒绝该修订，或在工作台重新选择并生成另一份稿件。

仅支持 8 MiB 内的 DOCX（最多 600 个非空段落、18 万字符、每段 6000 字符），不是 Word/WPS 全文编辑；页眉页脚、批注、嵌入附件及自动编号等需对照原件。无法回写的建议仍可人工处理。**解析在 Host 执行，但返回的节选会进入会话记录，并可能发送给当前模型；敏感合同先脱敏或确认允许使用当前路由。** 读前确认由技能约束，不是独立权限隔离。本功能不依赖 Alpha CLI、账号或私有 API。

## 合同版本对比审查（试用、未完成）

法律工作台通过 `law-contract` 的[版本对比分支](<skills/law-contract/branches/version-diff.md>)调用 `contract_diff`。将两份 DOCX 放在会话工作目录，明确原版 A 和修订版 B，并确认允许当前会话处理差异节选。对比完成后，点回复下方的「在右侧查看合同对比」，并排核对有变化的段落和表格单元格，无需展开执行过程（此界面由 `law-branding` 加载）。长结果按页返回；多个结果会标明文件对和本次显示的范围。续读期间不要替换源文件；刷新页面后可从原回复重新打开。

比对在 Host 内执行，不联网、不改原件、不接 Alpha；**返回的差异节选会进入会话记录、也可能发送给当前模型**。需要法律判断时另外指定审查立场；有具体法律问题时按技能流程核验公开法源，不提交合同内容。试用版不对照 Word 全文版式、自动编号、修订历史、批注或嵌入附件，暂不支持 PDF、OCR 或专用对照报告导出。

可复用合同或文书模板走[模板审查分支](<skills/law-contract/branches/template.md>)；要对照主合同、历次补充协议及附件确认新增、替换和优先适用的条款，走[补充协议分支](<skills/law-contract/branches/supplement.md>)，不把它当同一合同的两版对比。[合同审查分流](<skills/law-contract/references/review-routing.md>)和[采购检查清单](<skills/law-contract/references/procurement-checklist.md>)按需读取。

## 规章制度审查（试用）

在 `law` profile 中新建会话；若默认预设不是「法律工作台」，先在「设置 → Agent 预设」切换。把一份 DOCX 放进会话工作目录，或在请求中给出 Host 上的绝对路径。例如：「审查 `员工手册.docx`，适用于上海员工；重点看考勤、扣薪和奖惩」。

确认允许当前会话处理原文后，`law-compliance` 的[制度审查分支](<skills/law-compliance/branches/workplace-policy.md>)用 `policy_review_read` 分页读取正文、表格及段落定位，按需核对公开法源，再用 `policy_review_report` 核对每项引句确实出现在指定段落，最后在聊天中给出风险、依据核验状态、修改建议和待补材料。续读和报告绑定同一份文件版本；替换文件后请重新开始。

只读一份不大于 8 MiB 的 DOCX（最多 600 个非空段落、18 万字符，单段 6000 字符）。目前没有独立上传页面、PDF、OCR、旧 DOC 或 Word 修订稿导出，不覆盖原件；页眉页脚、批注、嵌入对象及自动编号等请核对原件。引句校验不等于验证实际审阅范围、法律依据或合规；未见程序材料不等于未履行。无需 Alpha CLI 或账号。**解析在 Host 上执行，返回的文字会进入会话记录并可能发给当前模型服务。** 读取前确认由技能流程约束，不是工具级权限隔离。线上查法只使用公开法源信息，不提交制度原文。

## 可选数据插件：默认不装、不启用

| 插件 | 上游与锁定版本 | DSH 安装包 |
|---|---|---|
| 华宇元典法律数据 | [元典官方仓库](https://github.com/yuandian-ailaw/yuandian_dsh_plugin) · `v0.1.10` | `huayu-yuandian-legal-data@0.1.10` |
| 企查查法律数据 | [DSH 插件上游仓库](https://github.com/duhu2000/qcc-mcp-legal-oauth) · `v0.1.5` | `qcc-dsh-mcp-legal-oauth@0.1.5` |

根套件不安装、加载或分发这两个插件。维护者要查看某个版本源码时，在仓库根目录按需获取对应子模块，例如 `git submodule update --init -- optional-connectors/yuandian`（企查查路径为 `optional-connectors/qcc-legal`）。主仓库只记录上游 URL 和固定提交，取出源码不会启用插件。

实际使用时，在 `law` profile 的「插件 → 添加插件」单独安装选中的上游发布包或可信制品，按上游说明授权；不用时可在该 profile 停用。若要撤销授权，先走上游的断开或撤销流程。安装前核对 DSH 兼容性：元典上游声明覆盖 `0.2.2-rc.5`；企查查 `0.1.5` 上游验证基线为 `0.2.0-rc.2`，本项目未验证 `0.2.2-rc.5`，遇到版本拦截不要强制启用。

## 中国大陆法律检索

[法律检索](<skills/law-research/SKILL.md>)是查法条、找案例、[类案检索与比对](<skills/law-research/workflows/similar-case-search-compare.md>)、选择数据源和查找办案资料的入口。[数据源分支](<skills/law-research/branches/data-sources.md>)和[接入手册](<skills/law-research/references/data-sources.md>)涵盖元典、企查查法律数据、北大法宝、威科先行、聚法：默认不启用，需在相应 profile 配置、授权并实测工具。无可用案例库时只查用户指定材料或获准公开网页；类案比对可用[四段综述模板](<skills/law-research/templates/case-report.md>)。Alpha CLI 未接入。

现成文稿的事实与引用核验、已有转写稿或记录整理，以及金额测算可从[工作台任务](<skills/law-workbench-tasks/SKILL.md>)进入。`law_court_fees` 仅用于中国大陆离婚案件受理费及可选保全申请费；没有专用法律期限计算器，期限核对须先确认起算事件和适用规则。转写稿整理只处理已提供的可读文字，不转写录音文件；这与上文供用户口述消息的 DSH 语音输入不同。

### 现有法规检索工具

`law_lookup` 和初始法规语料随「法律工作台」加载，无需另装 SkillHub 技能或 Python。可以问「查《中华人民共和国民法典》要约相关条文」，或「只用离线语料查民法典」。该工具不查裁判文书。

1. **官方优先并更新缓存**：向[国家法律法规数据库](https://flk.npc.gov.cn/)发送公开的法规标题关键词，定位对应法规并从官方发布的 DOCX 提取正文。拿到正文才写入当前 profile 下的 `cache/dsh-for-law/official-laws-v1`，按官方文档 ID 保存或更新，不改安装包。只向该站传公开法规标题；正文定位词和 `articles` 条号在本地匹配。不要把案情或用户材料填入检索参数。不支持的格式、附件或复杂排版需要核对官方原件。
2. **自动离线回退**：断网、没有匹配标题或拿不到可用正文时，搜索以前同步的官方缓存和随包法规文本。同一官方文档 ID 优先使用缓存，不覆盖历史版本的不同 ID。结果区分本次官方正文、历史官方缓存与随包快照；离线命中不代表已核验现行效力。显式离线、不发请求；可按结果 ID 续读正文。用户的私有材料仍由现有文件工具在指定目录单独搜索。

初始语料由 [lawtext/laws](https://github.com/lawtext/laws) 的法规文件提取，只带法规正文和必要的来源、版本元数据，不带网站、图片或旧技能的示例案例。详细来源与限制见 [语料说明](corpus/PROVENANCE.md)。
