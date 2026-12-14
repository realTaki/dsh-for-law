# 一次安装与分发

## 安装套件

此版本严格匹配 DSH `0.3.0-rc.2`（含完整预发布后缀）。桌面应用自带运行时；单独运行 DSH 或执行构建时，Node.js 版本须符合 `^24.22.3 || >=26.13.1`。套件与独立回收插件的 `engines.dsh` 必须一致。不要强制启用不兼容包；套件若被跳过，Host 文件服务不会获得回收保护。

- **已安装 DSH**：从 [GitHub Releases](https://github.com/realTaki/dsh-for-law/releases) 下载 `dsh-for-law-legal-suite-*.tgz`，按 `SHA256SUMS.txt` 核对，打开「插件 → 添加插件」并选择本地 `.tgz` 的绝对路径。不要使用 GitHub 自动生成的 **Source code** 压缩包。
- **本地开发**：检出套件仓库，在根目录运行 `git submodule update --init --checkout -- vendor/dsh-rm2trash` 和 `node scripts/verify-rm2trash.mjs --check`。根目录本身就是 bundle；在「添加插件」里选择其绝对路径。开发链接须先安装根包依赖。不需要初始化 `optional-connectors/`。
- **Git 地址**：DSH 随附的 pnpm 可把 `github:` 或 `git+https://github.com/...#<SHA>` 解析为 GitHub 源码归档。归档不含子模块内容，即使固定到 SHA 也不能安装此版本。需要用 Git 地址时，只有实际检出 Git 并递归获取子模块的方式才可用，例如有相应凭据的 `git+ssh://git@github.com/realTaki/dsh-for-law.git#<40 位提交 SHA>`；pnpm 会检出全部子模块，连可选连接器也必须可访问。

安装后：

1. 根包作为唯一依赖写入使用者 profile。
2. DSH 读取根 `cordis.patch.yml`。
3. 所有内部插件按子路径导出加载。
4. `plugins/skills` 注册随包技能。
5. 使用者无需进入 `plugins/` 或 `skills/` 分别安装。

根补丁也随包设置 [profile 的新会话默认权限](../README.md#会话权限默认完全权限)：安装并启用本套件后，在无更高优先级权限覆盖时自动使用「完全权限」，无需修改本地 profile 或另装权限插件。

安装会执行 Host 插件代码，应按 DSH 的正常权限与构建脚本审批流程操作。

### 回收插件随包预装

`vendor/dsh-rm2trash` 固定独立仓库的源码提交。根包直接导出 `vendor/dsh-rm2trash/src/` 下的入口；`package.json` 的 `files` 只放行运行文件，不分发子模块的 Git 元数据、测试、独立 bundle 配置或可选连接器，也没有第二份镜像。维护者更新并暂存 gitlink 后，在已初始化的检出目录内执行：

```sh
node scripts/verify-rm2trash.mjs --check
npm pack
node scripts/verify-rm2trash.mjs --verify-archive ./dsh-for-law-legal-suite-<version>.tgz
```

将命令中的 `.tgz` 路径换成 `npm pack` 输出的文件名。脚本确认子模块 `HEAD` 等于套件索引中的 gitlink，并逐字节核对工作树和 tarball 的运行文件与固定提交的 Git blob。源码归档不是构建输入。更换上游 DSH 时，先验证独立插件的文件移除、源文件移动及工具权限，再更新子模块和套件版本约束。构建前运行 `node scripts/installer/check-upstream.mjs --assert-runtime 0.3.0-rc.2` 核对声明；不要只修改版本号。

## 自动更新法律套件

1. **桌面整合包、`.tgz` 和本地目录安装不会自动更新。** 更新时先记录现有插件配置，再通过 DSH 插件管理器换装新版校验过的 `.tgz`，或使用新版整合安装包。更新器目前不下载或安装 Release 附件。装有旧版 GitHub HTTPS 套件的用户应先关闭「法律套件自动更新」，再手动迁移；旧更新器不知道 GitHub 源码归档已无法安装新版。
2. 「法律套件自动更新」（`law-auto-update`）默认开启。对于按完整 SHA 安装且能实际检出子模块的 Git 来源（例如上面的 SSH 方式），更新器会沿用原传输方式，DSH 安装并加载新版的 Host 代码，不逐次确认。新版更新器发现仅靠子模块提供回收后端的目标版本时，会在修改安装之前拒绝 HTTPS 归档路线，并在 Host 日志引导手动安装。可在「插件 → 法律套件」详情中关闭更新；profile 中已明确关闭的设置优先。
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

**迁移发布：在旧版 HTTPS 更新器用户完成手动迁移前，不要把首个仅从子模块加载回收后端的版本标为 latest。** 正式版标记会让旧更新器尝试通过不含子模块的 HTTPS 归档升级。迁移期间用预发布提供校验过的 `.tgz` 与桌面整合包，并通知旧用户先关闭旧更新器再换装。

迁移完成后，要让支持 Git 检出的更新器发现新版本，先把根 `package.json` 的 `version` 升为更高的稳定版本并提交，验证测试和打包内容，再给该提交打相同版本的标签（如 `v0.1.1`）并发布 GitHub Release（标为 latest，非草稿或预发布）。仅推送分支或标签不会触发更新；发布后不要移动标签。

## 桌面版整合安装包 CI

仓库提供 [`.github/workflows/build-desktop-installers.yml`](../.github/workflows/build-desktop-installers.yml)，每天 02:00 UTC（北京时间 10:00）自动检查官方 DSH 桌面版更新源（`https://download.deepseek.com/dsh-desk/feeds/<target>/stable[-mac].yml`）与本仓库提交。**只有 macOS、Windows 两个更新源均与套件及回收插件的固定 DSH 版本完全一致时，才构建和发布整合安装包**。不匹配时跳过两端，`force_build` 仅能绕过重复发布检查，不能绕过兼容性检查。两个平台的独立构建脚本也会在打包前核对版本。

- **macOS（Apple Silicon `.dmg`）**：由 `scripts/installer/build-macos.sh` 下载官方 `.dmg`，核对应用版本，用 `ditto` 原封不动提取 `DeepSeek Harness.app`（保留官方签名并执行 `codesign --verify`），连同本套件 `.tgz` 与 `scripts/installer/macos/postinstall` 打包为 `.pkg` 并封装进 `.dmg`。若更新源列出 `.dmg` 的 SHA-512 则验证该值；仅列出 `.zip` 时不将其校验值用于同名 `.dmg`。安装后以当前桌面用户身份将套件预装到默认 `desktop` profile。
- **Windows（x64 `.exe`）**：由 `scripts/installer/build-windows.ps1` 和 `scripts/installer/windows/installer.iss` 打包为 Inno Setup 外层安装器，先静默安装原版官方 DSH，再通过内置安装后逻辑将套件预装到默认 `desktop` profile。
- **统一从随包 `.tgz` 安装**：两种安装器都在构建时对照固定 Git blob 校验包内的回收插件，安装时将该包保存在用户的 `~/.dsh/bundles`，不需要 Git 或 SSH。套件依赖仍可能需要访问 npm registry。CI 同时发布 macOS 构建验证过的同一 `.tgz` 与 `SHA256SUMS.txt`，供已有 DSH 的用户手动安装。桌面整合包发布为 GitHub Prerelease（`--prerelease --latest=false`），不覆盖 `/releases/latest`，也不会触发 `law-auto-update`。
- **可选签名（GitHub Actions Secrets）**：未配置证书时跳过外层安装器签名直接产出测试包；正式分发可配置 macOS（`APPLE_INSTALLER_CERT_BASE64`、`APPLE_INSTALLER_CERT_PASSWORD`、`APPLE_INSTALLER_IDENTITY`，以及可选 `.dmg` 签名与 `APPLE_ID`/`APPLE_APP_PASSWORD`/`APPLE_TEAM_ID` 公证）与 Windows（`WINDOWS_CERT_BASE64`、`WINDOWS_CERT_PASSWORD`、`WINDOWS_TIMESTAMP_URL`）。
