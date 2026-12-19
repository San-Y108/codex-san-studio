# San Studio for Codex

[English](README.en.md) · [隐私与本机权限](docs/PRIVACY.md) · [安装指南](docs/INSTALL_AGENT.md) · [开源许可与致谢](THIRD_PARTY_NOTICES.md)

给 Codex 桌面端的输入框加上五个小伙伴、一行用量信息和可折叠的任务浮窗。保留原来的工作区、聊天区、发送和停止按钮。

![运行中的任务卡、五个角色与原生输入框，使用示例数据](docs/assets/hero.png)

## 解压后，双击 Start

先安装兼容的 Codex 桌面客户端，登录并使用过一次本地会话。按设备选择便携 ZIP。各平台包已包含 Node.js，无需安装 npm 依赖。源码 ZIP 需要自己准备 Node.js。

| 电脑 | 文件名结尾 | 启动文件 |
| --- | --- | --- |
| Mac，Apple 芯片 | `macos-arm64.zip` | `Start.command` |
| Mac，Intel 芯片 | `macos-x64.zip` | `Start.command` |
| Windows，Intel / AMD | `windows-x64.zip` | `Start.cmd` |
| Windows，ARM | `windows-arm64.zip` | `Start.cmd` |

1. 对照同版本 `SHA256SUMS.txt` [校验下载文件](docs/INSTALL_AGENT.md)，完整解压并打开 `San-Studio` 文件夹。
2. 如果 Codex 正在运行且尚未启用调试，请等手头工作完成后自行完全退出。双击 **Start**，保留弹出的终端窗口。
3. 进入本地会话，点输入框下方的「会话」核对标题。双击 **Status** 查看连接与数据状态。新对话还没有请求时，部分数值会留空。

**想恢复原样时**，在启动终端按 Ctrl+C。客户端保持运行。完全退出客户端可关闭本次调试端口，下次正常打开 Codex 即可。

> 这是独立开发的第三方工具。它会通过本机回环调试端口把界面组件加载到 Codex，读取本地会话记录。只建议在可信的个人电脑上运行。检测到原版 Powertools 自启动配置或窗口已加载原版时会停止，以免重复挂载。请先阅读[数据范围与风险](docs/PRIVACY.md)。

## 在输入框附近完成常用操作

在支持的首页，原生「此计算机」和项目选择器会贴近输入框，放在五个小伙伴左侧。窄窗口会分行。点击问候语可收起统计卡。

宽窗口中，六项统计和热力图并排显示。窗口变窄后，两块内容自动上下排列。首页按全部、近 30 天或近 7 天汇总本地记录。会话数按会话去重，排除已识别的子代理。高峰时段取本地时间请求次数最多的小时，常用模型按 Token 用量计算。选择「模型」可查看各模型占比。

![首页用量概览、原生项目选择器和五个角色](docs/assets/home.png)

| 点击位置 | 可以看到什么 |
| --- | --- |
| 会话或轮次 | 当前对话的模型、请求次数、Token 总量和最近轮次。点「切换」可临时看其他会话的统计 |
| 上下文环 | 最近一次模型请求的占用量和预计余量。未扣除系统预留及未发送草稿。「复制 /compact」只写入剪贴板 |
| 折线图标 | 顶层工具调用及实际操作的状态、时间和耗时。点「查看任务浮窗」可重新展开 |
| 5h 和周 | 客户端提供的当前账号额度与重置时间。数据不完整时可能只显示部分指标 |
| 调节图标 | 分别切换角色、玻璃输入框、首页统计和浮窗。侧栏 San Studio 的设置里还有总开关 |

![上下文与工具记录两个面板并排演示](docs/assets/details.png)

浮窗只显示公开任务状态、计时、工具事件和已有的公开计划。没有计划时不推测进度。以上所有预览均来自离线组件测试，使用合成数据。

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

维护者可用 Python 3.9+ 运行 `python3 scripts/package.py`。脚本下载锁定版本的官方 Node.js 归档并核验 SHA-256，按白名单在 `dist/` 构建四个 ZIP 和校验文件。可选的 `npm run test:ui` 需要开发环境中的 Playwright 与 Chrome，运行 `node scripts/studio-smoke.mjs --showcase` 可重建示例图。

## 兼容性与来源

Apple 芯片 Mac 的便携包做过隔离安装、卸载与状态检查。Intel Mac 和两种 Windows 包尚未在对应硬件实测。系统可能拦截未签名或未经公证的启动脚本。Linux 暂未提供启动器。客户端界面或本地日志格式变化可能导致部分控件无法定位，历史汇总首次加载也可能稍慢。

基于 [Codex Powertools v0.6.0](https://github.com/gaoyang/codex-powertools/tree/v0.6.0) 独立改编。详见 [MIT 许可](LICENSE)与[第三方声明](THIRD_PARTY_NOTICES.md)。本项目与 OpenAI 等厂商没有隶属或背书关系。
