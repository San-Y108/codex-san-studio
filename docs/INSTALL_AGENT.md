# San Studio for Codex 安装与验收

默认使用便携模式。启动器在前台运行，用户需要保留终端窗口。可选的固定安装只复制文件，仍需手动启动。整个过程无需管理员权限。

## 1. 检查环境

- 确认用户已安装支持本地会话的 Codex 桌面端，并至少使用过一次本地会话。启动器默认读取 `CODEX_HOME` 或 `~/.codex`。
- 选择对应的发行 ZIP。macOS 可运行 `uname -m`，其中 `arm64` 选 `macos-arm64`，`x86_64` 选 `macos-x64`。Windows 可在「设置 → 系统 → 系统信息」查看处理器类型，选择 `windows-x64` 或 `windows-arm64`。
- macOS arm64 做过隔离测试。其余三种包尚未在对应硬件上实测。暂不支持 Linux。
- 若发现原版 Codex Powertools 的自启动配置，或窗口已加载原版，Studio 会拒绝并行启动。macOS 下仅停用原服务但保留启动文件，依然会触发检查。保留现有安装，向用户说明冲突。不要自动卸载原版、删除启动项或清理 Codex 会话、配置和登录数据。

## 2. 校验并解压

从[项目发行页](https://github.com/San-Y108/codex-san-studio/releases/tag/v1.0.5)获取对应 ZIP 和同版本 [SHA256SUMS.txt](https://github.com/San-Y108/codex-san-studio/releases/download/v1.0.5/SHA256SUMS.txt)。在下载目录执行适合当前系统的命令，按实际版本和处理器替换文件名。

macOS 示例

```sh
shasum -a 256 San-Studio-v1.0.5-macos-arm64.zip
```

Windows PowerShell 示例

```powershell
Get-FileHash .\San-Studio-v1.0.5-windows-x64.zip -Algorithm SHA256
```

核对同名条目的全部散列值。若不一致，停止使用该包。完整解压到独立目录，保留 `San-Studio` 内的目录结构和 `runtime`。发行包自带 Node.js 24.24.0，无需另外安装 Node 或 npm。

## 3. 启动和核验

| 操作 | macOS | Windows |
| --- | --- | --- |
| 便携启动 | `Start.command` | `Start.cmd` |
| 查看状态 | `Status.command` | `Status.cmd` |
| 可选固定安装 | `Install.command` | `Install.cmd` |
| 移除固定副本 | `Uninstall.command` | `Uninstall.cmd` |

1. 先检查用户是否有正在进行的任务。若桌面端已运行且没有启用本地调试，提醒用户方便时保存工作、完全退出，再用 Start 启动。不要强制结束进程。
2. 双击 Start，保留终端窗口。启动器会打开客户端并使用随机本机回环调试端口，已有兼容实例时会尝试连接。
3. 进入已有的本地对话，另开 Status。观察「已连接本地会话」及轮次、上下文、工具、额度各项。勾号表示该项有数据，横线表示该项暂不可用。便携模式下「无完整副本」仅表示未检测到固定安装。
4. 从输入框下方打开「会话」核对标题，再查看「上下文」「工具」。手动「切换」只影响统计，点「恢复自动」可回到当前会话。任务进行时可从「工具 → 查看任务浮窗」检查活动。浮窗只展示已确认的计划。「已返回」仅表示收到响应，请另行核对操作结果。无需为验收发送新请求。
5. 记录版本、平台和实际可用项目。首次历史汇总可能较慢。新会话、没有工具调用或缺少额度信息时，部分指标可能为空。不要把「已挂载」当成全部数据已接入。

自定义路径时在解压根目录执行下列命令，替换实际路径。只需其中一个参数时可省去另一个。

```sh
./runtime/node desktop/agent.mjs start --app "/Applications/Codex.app" --home "$HOME/.codex"
```

```powershell
.\runtime\node.exe .\desktop\agent.mjs start --app "C:\Apps\Codex\Codex.exe" --home "$HOME\.codex"
```

## 4. 从源码启动

源码压缩包需要本机 Node.js。推荐 Node 24，也支持 22.x 的 22.15 及以上版本。运行主程序无需安装第三方依赖。在源码根目录执行以下命令。

```sh
node --version
npm start
```

另开终端，在同一目录运行 `npm run status`。可选安装用 `npm run setup`，卸载用 `npm run uninstall`。如需指定路径，使用 `npm start -- --app "应用路径" --home "Codex 数据目录"`。

## 5. 停止、更新与移除

在启动终端按 **Ctrl+C**。Studio 会尝试移除界面并保留客户端。完全退出桌面端才会关闭本次调试端口，再正常打开客户端即可恢复原生界面。

- **便携版**　结束后可删除解压目录。更新时将新版解压到新目录再启动。
- **固定副本**　按需运行 Install。macOS 位置为 `~/Applications/San Studio for Codex`，Windows 位置为 `%LOCALAPPDATA%\Programs\San Studio for Codex`。更新时先停止 Studio，再从新版解压目录运行 Install。
- **卸载**　保留原始解压包，从其中运行 Uninstall。Windows 需要从安装目录外执行。遇到已修改的文件或归属不明的目录，保留文件并说明原因，不要强行删除。

本项目依赖桌面端页面结构和本地数据格式，客户端更新后可能需要适配。调试端口具备控制页面的能力，请勿转发端口或提供给第三方。详情见[隐私说明](PRIVACY.md)。
