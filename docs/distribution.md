# 一次安装与分发

## 本地目录或 Git 仓库

使用者只需要提供仓库根目录。根目录本身就是 bundle：

```text
plugin_manager
  action: install_bundle
  target: /absolute/path/to/dsh-for-law
```

或安装 Git 地址；包位于仓库根目录时，pnpm 会直接获取该根包。安装后：

1. 根包作为唯一依赖写入使用者 profile。
2. DSH 读取根 `cordis.patch.yml`。
3. 所有内部插件按子路径导出加载。
4. `plugins/skills` 注册随包技能。
5. 使用者无需进入 `plugins/` 或 `skills/` 分别安装。

安装会执行 Host 插件代码，应按 DSH 的正常权限与构建脚本审批流程操作。

## 新增插件 checklist

1. 新建 `plugins/<id>/index.js`，不创建子包清单。
2. 在根 `cordis.patch.yml` 添加唯一 `id` 与完整子路径模块名。
3. 在 `docs/architecture.md` 补充职责。
4. 添加测试；如增加资源目录，更新根 `files`。
5. 运行 `npm pack --dry-run` 检查分发内容。

## 新增技能 checklist

1. 新建 `skills/law-<name>/SKILL.md`。
2. frontmatter 使用合法 kebab-case `name`，并提供明确 `description`。
3. 详细资料放 `references/`，由技能正文按需引用。
4. 确认 provider 能发现它，且不需要修改使用者的项目目录。
5. 测试重名优先级与缺失资源行为。

## 发布注意

`private: true` 不妨碍本地目录或 Git 安装，但会阻止直接发布 npm；如需公开发布，再移除该字段并配置包名与版本策略。`files` 同时服务于 npm 打包与 Git 依赖的打包结果，不能只验证 Git 工作区而忽略实际包内容。
