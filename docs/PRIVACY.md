# 隐私与本机权限

[返回使用说明](../README.md) · [Third-party notices](../THIRD_PARTY_NOTICES.md)

## 运行前

San Studio 是独立的本地桌面工具，使用 Chrome DevTools Protocol（CDP）加载界面。Start 启动桌面端时指定 `127.0.0.1` 与随机端口，已有兼容实例时可直接连接。调试权限很高，同机其他进程也可能访问客户端。请仅在可信电脑使用，不要向局域网或公网转发端口。按 Ctrl+C 停止界面增强后，**完全退出桌面端**才能关闭本次调试端口。

插件的运行代码没有远程分析、崩溃上传、远程素材、联网更新器或自动消耗额度的请求。构建脚本会从 nodejs.org 获取带校验的官方运行环境。Codex 自身的登录、网络请求、数据处理及同步由客户端控制。此说明只描述本项目。

## 数据如何使用

| 来源 | 用途 |
| --- | --- |
| 当前用户的进程列表和桌面端本机端口文件 | 匹配兼容窗口，排除独立预览实例。Windows 还会查询已安装应用和原版 Powertools 的启动项 |
| 指定 Codex 数据目录下的 `config.toml`、全局状态文件 | 获取界面语言、解析新对话与本地线程的绑定 |
| `state_*.sqlite`、`.codex-global-state.sqlite`、`session_index.jsonl` | 以只读查询识别本机会话、标题、文件位置和时间。手动选择最多显示最近 50 条及当前会话 |
| `sessions/` 和 `archived_sessions/` 的 JSONL 与 Zstandard 日志 | 解析本地模型用量、上下文、轮次、活跃状态、工具类别、执行时长和公开计划。历史统计按本地数据目录汇总 |
| 当前桌面窗口 | 识别原生输入框、侧栏、工作状态与当前账号的额度。仅有原生侧栏数据时按窗口标签读取。检测到账号或额度查询后只使用身份匹配的数据，不套用其他账号的额度 |

日志行本身可能包含对话、附件、命令和结果。程序在本机解析记录，界面统计不展示命令正文、参数、工具输出或隐藏推理。为区分执行结果，Studio 在本地检查状态字段、命令退出码和有限的工具响应标记，传给面板的是状态摘要。公开计划的步骤文字可能包含任务信息。原生窗口会收到会话标题、项目短名、会话及请求标识、模型、时间和统计值。切换账号并不分隔同一数据目录内的历史记录。共享电脑请使用独立的系统账户与数据目录。录屏、分享窗口或截图前检查这些信息。

## 写入范围

- Studio 进程的状态缓存位于 macOS 的 `~/Library/Caches/codex-san-studio` 或 Windows 的 `%LOCALAPPDATA%\codex-san-studio`，存放进程号及状态标签。正常退出时移除状态文件。异常退出可能留下缓存。
- 角色、语言和外观等偏好保存在客户端的本地存储中。卸载不会清理客户端存储，也不会删除原有会话、配置或登录状态。
- 点击「复制 /compact」会写入剪贴板。启动器不自动发送消息。可选 Install 只向[固定目录](../README.md)复制程序及校验清单，卸载只移除已验证的受管文件。

## 报告问题

请用合成内容复现，提供系统和应用版本、操作步骤以及脱敏后的状态标签。不要提交真实会话日志、聊天截图、数据库、认证文件、密钥、个人路径或整份终端输出。项目示例图仅使用隔离页面中的模拟内容。

## English summary

The launcher reads local Codex logs and indexes and connects to a loopback debugging endpoint. Local processes may have powerful access to this endpoint. Use a trusted computer and fully quit the desktop app to close the port. The app reads local records that can contain private content. Conversation titles, shortened project names, identifiers, usage, tool metadata and public plan steps can appear in the local renderer. History spans the selected data directory and may include other logins. Keep screenshots and logs private. No analytics, remote updater or quota-triggering request is included in the Studio runtime. Codex itself has its own data practices. Local preferences can outlive an uninstall.
