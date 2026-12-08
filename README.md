# Legal Suite 目录约定

本仓库只有一个可安装的 npm 包：根目录的 `package.json`。内部插件是根包的子路径模块，技能是根包携带的资源；不需要逐个安装，也不使用 pnpm workspace 拆成多个独立包。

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

这是目标布局骨架。`plugins/*/index.js` 目前是空实现，技能正文也尚未编写；因此现在安装只会得到一个空 bundle，不具备法律能力。完成实现和测试后，安装目标始终是**仓库根目录**。
