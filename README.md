# Legal Suite 目录约定

本仓库只有一个可安装的 npm 包：根目录的 `package.json`。内部业务插件是根包的子路径模块，侧栏品牌插件使用根包入口，技能是根包携带的资源；不需要逐个安装，也不使用 pnpm workspace 拆成多个独立包。

```text
dsh-for-law/
├── package.json                 # 唯一包清单、exports、files、bundle 声明
├── cordis.patch.yml             # 唯一总装载清单：一次启用全部插件与预设
├── README.md
├── locale/                      # bundle 显示信息，按需添加 zh.json / en.json
├── plugins/                     # 每个子目录是一个 Cordis 插件，不是独立包
│   ├── core/index.js
│   ├── research/index.js
│   ├── matters/index.js
│   ├── documents/index.js
│   ├── contracts/index.js
│   ├── deadlines/index.js
│   └── skills/index.js          # 把 skills/ 注册到 ctx.skills 的引导插件
├── skills/                      # 随包分发，不依赖使用者 repo 的 .agents/skills
│   ├── law-intake/
│   │   ├── SKILL.md
│   │   └── references/
│   └── ...
├── docs/                        # 架构、安装、隐私文档
└── .local/                      # 本机运行数据，默认不提交、不打包
    └── cases/
```

## 核心规则

1. **只保留根 `package.json`。** `plugins/*` 与 `skills/*` 内不再放 `package.json`。
2. **插件通过子路径导出。** 例如 `@dsh-for-law/legal-suite/plugins/research` 映射到 `plugins/research/index.js`。
3. **根 patch 统一挂载。** 新增插件时同时添加导出规则和 patch 行；安装根目录即可得到全部能力。
4. **技能由 `plugins/skills` 注册。** 不使用只扫描当前项目的 `.agents/skills`，否则别人安装 bundle 后技能不会随包过去。
5. **`files` 是分发边界。** Git 安装与 npm 发布都按它确定包内容；新增运行时目录必须同步更新。
6. **真实案件材料不放包内。** 运行数据写入使用者的 `.local/cases` 或其他明确配置的数据目录，绝不写进插件安装目录。

## 当前状态

本机测试使用独立的 `law` profile，**不要在 `desktop` 的插件页安装这个开发版**。在 macOS 上可从终端启动已安装套件的测试配置：

```sh
"/Applications/DeepSeek Harness.app/Contents/Resources/runtime/cli/bin/dsh" --profile law --host 127.0.0.1 --port 0
```

首个可用模块是侧栏品牌插件。在 DSH 的「插件 → 添加插件」中安装套件包（开发时也可链接已装好依赖的仓库根目录），再到「法律套件」详情里，用同名的「法律套件」插件行（ID：`law-branding`）上的开关控制左上角品牌和新会话的模式选择框。开启后使用临时天平图标及「法律工作台」（英文为 Legal workbench），并隐藏模式选择框；关闭该行可恢复原有品牌和模式选择框，不改变套件配置的新会话默认预设。不改动系统应用图标或官方插件。

## 法律套件自动更新

「法律套件自动更新」默认开启，仅对从 `realTaki/dsh-for-law` 的完整提交 SHA 安装的套件生效。它只自动安装本套件的较新 GitHub 稳定版，不逐次确认；可在「插件 → 法律套件」详情中关闭。[安装、迁移及发布约定](docs/distribution.md#自动更新法律套件)

## 浏览器操作

从 Git 或打包后的 `.tgz` 安装法律套件时，DSH 的包管理器会一起安装固定版本的 Playwright MCP，不需要另装 Node、npm 或 Chrome 扩展。本地源码目录若是用 `link:` 安装的开发链接，须先在仓库根目录安装依赖。

首次使用可在「法律工作台」里说「用浏览器打开 example.com，告诉我页面标题」。调用时会在运行 DSH 的机器上打开独立 Chrome 窗口，不读取日常 Chrome 的登录状态。需要登录时请直接在该窗口输入凭据，不要发到对话里；关闭独立浏览器后，下次需重新登录。助手读取的网页内容可能进入模型上下文和会话记录。套件不开放任意代码执行、文件上传和网页自注册的工具。

DSH 桌面右侧栏自带的浏览器是用于人工浏览的 Electron WebView，不是这里的 Playwright 控制目标。未安装 Chrome 时，套件不会自动下载浏览器。

## 本地使用：关闭 DeepSeek 账号登录

套件关闭 DeepSeek 账号服务、设置里的账号页、侧栏登录/退出菜单以及依赖该账号的模型线路。左下角保留 DSH 原生「设置」按钮；其他模型线路（例如 Codex Pi 和 API Key）仍按自己的配置与认证方式运行。此配置不清除现有登录凭据，也不关闭本地 Web 访问保护；仅在安装并启用套件的 profile 生效。

## 会话日志上传默认关闭

套件默认不随 DeepSeek 官方模型 API 请求上传 Session Log，并隐藏「设置 → 通用」中的对应开关。此项不影响本地会话保存，也不改动独立的反馈遥测设置。已有 profile 的高优先级配置仍可覆盖上传默认值。

## 新会话默认完全权限

安装套件的 profile 只提供「完全权限」预设，并将其设为新会话默认值。该模式下，工具可以在当前系统用户权限范围内访问工作区以外的文件，DSH 不弹出权限审批。套件隐藏输入区的权限选择器和「设置 → 通用」中的默认权限项；已创建的会话不会被自动提权，恢复旧会话时也保留其原有权限。

## 精简「更多」菜单

启用 `law-branding` 时，套件隐藏会话标题右上角的「…」按钮，保留旁边的右侧栏开关，不影响其他位置的右键菜单。此项仅隐藏入口，不禁用日志导出、反馈或在应用中打开的底层能力。升级 DSH 后需复查此处样式，因为这个按钮尚无独立的公开扩展点。

套件关闭内置 `entry-customization` 模块，移除左侧导航下方的「更多」以及同模块提供的「更多会话视图」和「更多工具」菜单。三个菜单里的「浏览更多插件」和「创建你的插件」入口随之移除；独立的「插件」页和「设置」仍保留。

套件还停用诊断用的「轨迹」视图及其临时工具结果检查器，不删除或改写已保存的会话记录。只剩「对话」视图时，标签栏也不再显示，可直接进入对话。

## 法律助手预设

套件关闭右侧栏的「新建终端」及其快捷入口，保留文件、文档预览和合同对比。法律助手用本会话获准的工具完成技术步骤，不要求律师运行命令；确需用户配合时，只请求必要的材料、专业确认或授权。

安装整包会注册 **法律工作台**（`legal-workbench`）Agent 预设，并将它设为新会话默认值。启用 `law-branding` 时，新会话不再显示模式选择框；「设置 → Agent 预设」仍可更改默认模式，已有会话的模式标签也保留。这不是锁定模式：如果所在 profile 有优先级更高的默认预设配置（包括在设置里手动保存的选择），以该配置为准。已开始的会话不会被切换。`law` 是测试用 DSH profile 的名字，不是会话中的 Agent 预设名。

[法律助手模板](plugins/legal-assistant/templates/) 随包分发，由预设内的 `law-templates` 插件注册到 DSH 系统提示词。身份替换当前会话的默认身份，行为规则、工作区指引、工具说明和用户画像作为独立提示词区段追加。模板不需要 Alpha 账号，不会向项目写入 `AGENTS.md`、覆盖用户已有指令、保存用户画像，或自动接入第三方渠道和数据库。实际使用项目时，DSH 仍按正常规则加载该项目自己的工作区指令。

法律预设挂载 DSH 自带的结构化提问、网页搜索/抓取、文件、技能和 Office 工具；模型与网页提供方沿用所在 profile 的设置。

[中国法律文书起草技能](skills/cn-document-drafting/SKILL.md)提供[普通文书与要素式文书索引](skills/cn-document-drafting/CATALOG.md)和[通用起草与复核流程](skills/cn-document-drafting/workflow/COMMON.md)。[软件著作权登记材料指南](skills/cn-document-drafting/documents/ordinary/ip-registration/software-copyright/GUIDE.md)覆盖源程序文档、说明书、界面截图和申请表字段草稿。随技能提供本地源程序脚本：先清点并锁定收录计划，确认后再生成 DOCX，读回复核源码、分页标记和页眉结构。脚本不验证 Word 实际分页，不依赖软著工坊插件；技能不调用外部文书服务，也不提供官方表式。

## 合同版本对比审查（试用、未完成）

[合同版本对比审查技能](skills/law-contract-version-review/SKILL.md)和 `contract_diff` 随法律工作台注册。将两份 DOCX 放在会话工作目录，明确原版 A 和修订版 B，并确认允许当前会话处理差异节选。对比完成后，点回复下方的「在右侧查看合同对比」，并排核对有变化的段落和表格单元格，无需展开执行过程（此界面由 `law-branding` 加载）。长结果按页返回；多个结果会标明文件对和本次显示的范围。续读期间不要替换源文件；刷新页面后可从原回复重新打开。

比对在 Host 内执行，不联网、不改原件、不接 Alpha；**返回的差异节选会进入会话记录、也可能发送给当前模型**。需要法律判断时另外指定审查立场；有具体法律问题时按技能流程核验公开法源，不提交合同内容。试用版不对照 Word 全文版式、自动编号、修订历史、批注或嵌入附件，暂不支持 PDF、OCR 或专用对照报告导出。
