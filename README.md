# San Studio for Codex

[English](README.en.md) · **[下载最新版](https://github.com/San-Y108/codex-san-studio/releases/latest)** · [安装与排查](docs/INSTALL_AGENT.md) · [隐私说明](docs/PRIVACY.md) · [MIT 许可](LICENSE)

给 Codex 桌面端加上五个动态角色、一张用量热力图和可折叠的任务浮窗。你仍然在原来的工作区写消息、选模型、发送和停止任务。

![输入框上方的五个角色，以及显示计时、公开计划和最近工具操作的任务浮窗](docs/assets/hero.png)

## 下载便携版

**[v1.0.5 发布页](https://github.com/San-Y108/codex-san-studio/releases/tag/v1.0.5)** · [SHA-256 校验文件](https://github.com/San-Y108/codex-san-studio/releases/download/v1.0.5/SHA256SUMS.txt) · [如何校验](docs/INSTALL_AGENT.md#2-校验并解压)

先安装兼容的 Codex 桌面端，登录后使用一次本地会话。下表的 ZIP 都自带 Node.js，无需另装 Node、npm 或原版 Powertools。GitHub 的 “Source code” 和文件名带 `source` 的压缩包供开发者使用。

| 你的电脑 | 直接下载 ZIP | 解压后双击 |
| --- | --- | --- |
| Mac · Apple 芯片（M 系列） | [macOS ARM64](https://github.com/San-Y108/codex-san-studio/releases/download/v1.0.5/San-Studio-v1.0.5-macos-arm64.zip) | `Start.command` |
| Mac · Intel 处理器 | [macOS x64](https://github.com/San-Y108/codex-san-studio/releases/download/v1.0.5/San-Studio-v1.0.5-macos-x64.zip) | `Start.command` |
| Windows · Intel / AMD 64 位 | [Windows x64](https://github.com/San-Y108/codex-san-studio/releases/download/v1.0.5/San-Studio-v1.0.5-windows-x64.zip) | `Start.cmd` |
| Windows · ARM 处理器 | [Windows ARM64](https://github.com/San-Y108/codex-san-studio/releases/download/v1.0.5/San-Studio-v1.0.5-windows-arm64.zip) | `Start.cmd` |

不确定选哪个？Mac 打开「苹果菜单 → 关于本机」，查看芯片或处理器。Windows 打开「设置 → 系统 → 系统信息」，查看系统类型。暂不支持 Linux。

## 首次启动

1. **完整解压。** 核对下载文件的 SHA-256 后，Mac 双击 ZIP，Windows 右键选择「全部解压」。打开解压出的 `San-Studio` 文件夹，保留其中的 `runtime` 目录。
2. **保存工作并退出已打开的普通客户端。** 等进行中的任务完成，Mac 可按 `⌘ Q`，Windows 如有托盘图标，请从托盘退出。如果检测到原版 Powertools 的自启动配置，Studio 会停止加载。Mac 上即使服务已经停用，只要原启动文件还在，仍会提示冲突。
3. **双击上表中的 Start，保持终端窗口打开。** Studio 会启动桌面端，或连接已有的兼容实例。便携模式可以直接用，`Install` 仅用于保存固定副本。
4. **核对连接。** 打开已有的本地对话，点输入框下方的「会话」核对标题。双击 `Status.command` 或 `Status.cmd` 查看连接与数据状态。便携模式显示「无完整副本」也可以正常使用。

> [!IMPORTANT]
> 这是独立开发的第三方工具。它会读取本地会话记录，并通过仅限本机的调试端口把界面加载到 Codex。请在可信电脑上运行，勿转发调试端口。启动脚本未经签名，系统可能提示风险。请先核对来源、校验值和[数据访问范围](docs/PRIVACY.md)。

**恢复原界面**　到启动终端按 `Ctrl+C`。Codex 会继续运行。完全退出桌面端可关闭调试端口，下次从原来的图标启动 Codex 即可。

## 首页和输入框

![六项用量统计和热力图并排显示，设备与项目选择器位于输入框上方](docs/assets/home.png)

在支持的首页，原生「此计算机」和项目选择器会贴近输入框，放在五个小伙伴左侧。窄窗口会分行。高度不足时，首页会压缩标题间距和热力图高度，给输入框与底栏留出空间。点击问候语可收起或展开统计卡。

宽窗口中，六项统计和热力图并排显示。窗口变窄后，两块内容自动上下排列。首页按全部、近 30 天或近 7 天汇总本地记录。会话数按会话去重，排除已识别的子代理。高峰时段取本地时间请求次数最多的小时，常用模型按 Token 用量计算。选择「模型」可查看各模型占比。

## 会话、上下文与工具记录

| 点击位置 | 可以看到什么 |
| --- | --- |
| 会话或轮次 | 当前对话的模型、请求次数、Token 总量和最近轮次。点「切换」可临时看其他会话的统计 |
| 上下文环 | 最近一次模型请求的占用量和预计余量。未扣除系统预留及未发送草稿。「复制 /compact」只写入剪贴板 |
| 折线图标 | 顶层工具调用及实际操作的状态、时间和耗时。点「查看任务浮窗」可重新展开 |
| 5h 和周 | 客户端提供的当前账号额度与重置时间。数据不完整时可能只显示部分指标 |
| 调节图标 | 分别切换角色、玻璃输入框、首页统计和浮窗。侧栏 San Studio 的设置里还有总开关 |

![上下文与工具记录两个面板并排演示](docs/assets/details.png)

浮窗只展示已确认的公开计划。计划更新失败时，仍显示上一次已确认的步骤。「已返回」表示收到了工具响应，执行结果仍待确认。工具报告错误或命令以非零状态退出时会标为「失败」。以上所有预览均来自离线组件测试，使用合成数据。

## 常见问题

- **统计卡没展开？** 窗口较小时默认收起，点首页问候语可展开。首次汇总可能需要一点时间。没有本地记录时会显示空状态。
- **额度或上下文没有数字？** 打开已有的本地会话。上下文需要最近的请求记录，额度优先使用与当前账号匹配的实时数据。只有原生侧栏数据时，按「5 小时」和「周」标签读取百分比。切换账号后缺少可信数据时，额度暂时留空。示例图中的数据不会写入你的账号。
- **启动后没看到角色？** 保持启动终端打开，查看 Status 的提示。检查是否有原版 Powertools 在运行、客户端是否已完全退出再由 Start 启动。非默认安装路径可按[指定路径启动](docs/INSTALL_AGENT.md#3-启动和核验)。

## 固定安装与更新

便携使用无需安装。双击 **Install** 可把运行文件复制到下面的用户目录，以后双击其中的 **Start**。安装不会注册登录项或后台服务。

- macOS 使用 `~/Applications/San Studio for Codex`
- Windows 使用 `%LOCALAPPDATA%\Programs\San Studio for Codex`

更新时先停止 Studio，再从新解压包运行 **Install**。移除时从原始解压包运行 **Uninstall**，Windows 尤其需要保留这份包。已修改的受管文件会阻止覆盖或删除。独立添加的文件会保留。便携版停止后直接移走其文件夹即可。

## 从源码运行

建议 Node.js 24，也支持 22.15 及以上的 22.x 版本。运行时仅使用 Node.js 内置模块。项目设置了 npm 发布保护，源码按 MIT 许可提供。

```sh
node -v
npm test
npm start
```

另开终端运行 `npm run status`。也可执行 `npm run setup` 和 `npm run uninstall` 管理固定副本。自定义路径可用 `npm start -- --app "/Applications/Codex.app" --home "$HOME/.codex"`。

维护者可用 Python 3.9+ 运行 `python3 scripts/package.py`。脚本下载锁定版本的官方 Node.js 归档并核验 SHA-256，按白名单在 `dist/` 构建四个便携 ZIP 和校验文件。可选的 `npm run test:ui` 需要开发环境中的 Playwright 与 Chrome，运行 `node scripts/studio-smoke.mjs --showcase` 可重建示例图。

## 兼容性与来源

Apple 芯片 Mac 的便携包做过隔离安装、卸载与状态检查。Intel Mac 和两种 Windows 包尚未在对应硬件实测。系统可能拦截未签名或未经公证的启动脚本。Linux 暂未提供启动器。客户端界面或本地日志格式变化可能导致部分控件无法定位，历史汇总首次加载也可能稍慢。

基于 [Codex Powertools v0.6.0](https://github.com/gaoyang/codex-powertools/tree/v0.6.0) 独立改编。详见 [MIT 许可](LICENSE)与[第三方声明](THIRD_PARTY_NOTICES.md)。本项目与 OpenAI 等厂商没有隶属或背书关系。
