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

根补丁也随包设置 [profile 的新会话默认权限](../README.md#会话权限默认完全权限)：安装并启用本套件后，在无更高优先级权限覆盖时自动使用「完全权限」，无需修改本地 profile 或另装权限插件。

安装会执行 Host 插件代码，应按 DSH 的正常权限与构建脚本审批流程操作。

### 回收插件随包预装

`vendor/dsh-rm2trash` 固定独立仓库的源码提交。根包只分发 `plugins/rm2trash` 的运行时镜像；即使 Git 归档或离线 `.tgz` 不含子模块检出内容，用户也不需要额外安装。维护者更新 gitlink 后运行 `node scripts/sync-rm2trash.mjs --sync` 并一起提交镜像。CI 从固定子模块提交核验镜像；更换上游 DSH 时须重验文件服务的内部回收接点。

## 自动更新法律套件

1. 在支持 Git bundle 更新的 DSH（本实现按 `0.2.2-rc.5` 的接口开发）中，用「插件 → 添加插件」安装一个**已经包含更新器**的可信版本。安装地址形如 `git+https://github.com/realTaki/dsh-for-law.git#<40 位提交 SHA>`，请先把占位符替换为该 GitHub Release 对应的实际提交。旧版本若用分支、标签或本地链接安装，请先记录当前配置，再用 DSH 插件管理器移除旧包并按 SHA 重新安装；无需修改 profile 清单。
2. 「法律套件自动更新」（`law-auto-update`）默认开启，仅对上述按完整 SHA 安装的套件生效。DSH 会安装并加载新版的 Host 代码，不逐次确认。不希望无人值守安装时，可在「插件 → 法律套件」详情里关闭；profile 中已明确关闭的设置优先。
3. 启用约 5 分钟后首次检查，之后每 6 小时检查一次。只读 GitHub 标为 latest 的正式 Release；只更新版本号更高的 `@dsh-for-law/legal-suite`，不会跟踪 `main`，也不会更新其他 bundle。版本号来自 Release 的 `vX.Y.Z`（也接受 `X.Y.Z`）标签，并与对应提交的根包清单核对；安装地址始终锁定到完整 SHA。检查不发送案卷或会话数据。
4. 检查和更新结果见 DSH Host 日志中的 `[law-auto-update]`（从终端启动 Host 时可直接看终端输出），不弹通知。若提示需要重启，更新器会暂停到下次启动，不会自行重启。如果 DSH 拒绝不兼容的版本、要求批准新的构建脚本，或恢复旧版本失败，请用插件管理器检查；更新器不会替你批准或强行安装。关掉开关可停止后续检查，不会中断已交给 DSH 的安装或回滚。

### 私有 GitHub 仓库

如果匿名访问仓库返回 404，请先确认仓库地址和权限。私库需要给启动 DSH Host 的进程传入 `DSH_FOR_LAW_GITHUB_TOKEN`：使用只授权给 `realTaki/dsh-for-law` 的 GitHub fine-grained token，并授予 **Contents: Read-only**。不要把令牌写进仓库、插件设置或对话。公开仓库无需此变量。

更新器只把该令牌发送给本仓库的 GitHub API，用于查询 Release、标签和清单，不写进安装地址。私库的下载仍须由运行 DSH 的机器配置可非交互使用的 Git 凭据；如果靠 SSH，可从 `git+ssh://git@github.com/realTaki/dsh-for-law.git#<40 位提交 SHA>` 安装，后续更新会沿用 SSH。开关开启不代表凭据有效；首次检查后查看 Host 日志确认。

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

要让更新器发现新版本，先把根 `package.json` 的 `version` 升为更高的稳定版本并提交，验证测试和打包内容，再给该提交打相同版本的标签（如 `v0.1.1`）并发布 GitHub Release。确认该 Release 被标为 latest、不是草稿或预发布。仅推送分支或标签不会触发更新；发布后不要移动标签。

## 桌面版整合安装包 CI

仓库提供 [`.github/workflows/build-desktop-installers.yml`](../.github/workflows/build-desktop-installers.yml)，每天 02:00 UTC（北京时间 10:00）自动检查官方 DSH 桌面版更新源（`https://download.deepseek.com/dsh-desk/feeds/<target>/stable[-mac].yml`）与本仓库提交，有更新时自动构建并发布整合安装包：

- **macOS（Apple Silicon `.dmg`）**：由 `scripts/installer/build-macos.sh` 下载官方 `.dmg` 并校验 SHA-512，用 `ditto` 原封不动提取 `DeepSeek Harness.app`（保留官方签名并执行 `codesign --verify`），连同本套件 `.tgz` 与 `scripts/installer/macos/postinstall` 打包为 `.pkg` 并封装进 `.dmg`。安装后以当前桌面用户身份将套件预装到默认 `desktop` profile。
- **Windows（x64 `.exe`）**：由 `scripts/installer/build-windows.ps1` 和 `scripts/installer/windows/installer.iss` 打包为 Inno Setup 外层安装器，先静默安装原版官方 DSH，再通过内置安装后逻辑将套件预装到默认 `desktop` profile。
- **兼容 `law-auto-update`**：安装后优先尝试按固定 40 位提交 SHA 安装（离线或无 `git` 时自动回退到随包 `.tgz`）；桌面整合包发布为 GitHub Prerelease（`--prerelease --latest=false`），不会覆盖 `/releases/latest`。
- **可选签名（GitHub Actions Secrets）**：未配置证书时跳过外层安装器签名直接产出测试包；正式分发可配置 macOS（`APPLE_INSTALLER_CERT_BASE64`、`APPLE_INSTALLER_CERT_PASSWORD`、`APPLE_INSTALLER_IDENTITY`，以及可选 `.dmg` 签名与 `APPLE_ID`/`APPLE_APP_PASSWORD`/`APPLE_TEAM_ID` 公证）与 Windows（`WINDOWS_CERT_BASE64`、`WINDOWS_CERT_PASSWORD`、`WINDOWS_TIMESTAMP_URL`）。
