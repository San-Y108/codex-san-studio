# San Studio for Codex

[简体中文](README.md) · **[Latest release](https://github.com/San-Y108/codex-san-studio/releases/latest)** · [Installation guide in Chinese](docs/INSTALL_AGENT.md) · [Privacy](docs/PRIVACY.md) · [MIT license](LICENSE)

San Studio adds five animated companions, a usage heatmap and a collapsible task card to Codex Desktop. It keeps your workspace, sidebar, editor, model picker and send and stop controls in place.

![Composer with five companions and a task card showing elapsed time, public plan steps and recent tools](docs/assets/hero.png)

## Download a portable ZIP

**[v1.0.5 release](https://github.com/San-Y108/codex-san-studio/releases/tag/v1.0.5)** · [SHA-256 checksums](https://github.com/San-Y108/codex-san-studio/releases/download/v1.0.5/SHA256SUMS.txt)

Install a compatible Codex desktop client, sign in and use a local conversation once. The four downloads below include Node.js. You can skip npm and the original Powertools installation. The source archives are for developers.

| Computer | Direct ZIP download | Launch after extraction |
| --- | --- | --- |
| Mac with Apple silicon (M series) | [macOS ARM64](https://github.com/San-Y108/codex-san-studio/releases/download/v1.0.5/San-Studio-v1.0.5-macos-arm64.zip) | `Start.command` |
| Mac with an Intel processor | [macOS x64](https://github.com/San-Y108/codex-san-studio/releases/download/v1.0.5/San-Studio-v1.0.5-macos-x64.zip) | `Start.command` |
| 64-bit Windows on Intel or AMD | [Windows x64](https://github.com/San-Y108/codex-san-studio/releases/download/v1.0.5/San-Studio-v1.0.5-windows-x64.zip) | `Start.cmd` |
| Windows on Arm | [Windows ARM64](https://github.com/San-Y108/codex-san-studio/releases/download/v1.0.5/San-Studio-v1.0.5-windows-arm64.zip) | `Start.cmd` |

On macOS, check **Apple menu → About This Mac**. On Windows, check **Settings → System → About → System type**. Linux is currently unsupported.

## First launch

1. **Verify and extract the entire ZIP.** Compare the digest with the matching entry in [SHA256SUMS.txt](https://github.com/San-Y108/codex-san-studio/releases/download/v1.0.5/SHA256SUMS.txt). Use `shasum -a 256 <filename>` on macOS or `Get-FileHash <filename> -Algorithm SHA256` in Windows PowerShell, replacing `<filename>` with the ZIP name. Double-click the ZIP on macOS or choose **Extract All** on Windows. Open the extracted `San-Studio` folder and keep its `runtime` folder in place.
2. **Save your work and quit any normally running client.** Wait for active tasks to finish. On macOS use `⌘ Q`. On Windows check the system tray. If Studio detects an original Powertools startup entry or a window already running Powertools, it stops to avoid a conflict. On macOS a disabled startup entry can still trigger this check if the launch file remains in place.
3. **Double-click Start and leave its terminal open.** Studio launches the client or connects to an existing compatible instance. The optional **Install** script saves a separate copy.
4. **Check the connection.** Open an existing local conversation and click **会话** below the composer to check the title. Double-click `Status.command` or `Status.cmd` to inspect the connection. The message **无完整副本** is normal in portable mode.

> [!IMPORTANT]
> This third-party tool reads local session records and uses a loopback debugging port to load the interface. Use a trusted computer and keep the port private. The launch scripts are unsigned and may trigger system warnings. Verify the source and checksums and read the [privacy notes](docs/PRIVACY.md) before running them.

The Apple silicon Mac package has been tested for installation, status and removal in isolation. The other three packages have not been tested on their target hardware. The launcher and some Studio controls use Chinese.

## Home view and composer

![Six usage metrics, heatmap, project selector and companions above the composer](docs/assets/home.png)

The home view summarizes all local usage or the last 30 or 7 days. In narrow windows the dashboard reduces vertical spacing to keep the composer and status bar visible. Click the greeting to expand or collapse it. Session counts exclude known subagents. The busiest hour uses local request times. The top model is ranked by token usage. Empty histories show an empty state. All previews here use synthetic data.

## See what Codex is doing

- **会话 · Conversation** shows model requests, token totals and recent turns. **切换** selects another local conversation for statistics only. **恢复自动** follows the active chat again.
- **上下文 · Context** estimates free space from the most recent request. System reserves and unsent drafts may reduce the space available. **复制 /compact** only copies the command.
- **工具 · Tools** separates top-level calls from individual actions and shows recorded durations and outcomes. **查看任务浮窗** reopens the card with elapsed time, recent tools and the last confirmed public plan. A failed plan update keeps the previous steps. **已返回** means a response arrived without confirmation of success. Explicit errors and nonzero command exit codes are marked **失败**. Private reasoning is never displayed.
- **额度 · Quota** prefers verified data for the current account. Sidebar-only clients use the labels on the 5-hour and weekly percentages. Unverified values stay blank after account changes. **外观 · Appearance** lets you toggle the companions, glass styling, home view and task card individually.

![Context and tool panels rendered with synthetic data](docs/assets/details.png)

## Stop, install or update

Press **Ctrl+C** in the Studio terminal to remove the enhancements. Codex stays open. Quit the desktop app fully to close its debugging endpoint. To run without Studio next time, open Codex normally.

**Install** is optional. It copies Studio to `~/Applications/San Studio for Codex` on macOS or `%LOCALAPPDATA%\Programs\San Studio for Codex` on Windows. Start it manually from that folder. Installation does not add a background service or login item.

Keep the extracted package. After stopping Studio, run **Uninstall** from that package to remove the installed copy. Windows requires this separate copy for removal. If you only used portable mode, delete the extracted folder when done. To update, extract a new release separately and run its **Start** or **Install** file.

## Run from source

Use Node.js 24 or Node.js 22.15+ on the 22.x line. Studio uses built-in Node.js modules. No dependency installation is required to run it.

```sh
node --version
npm start
```

In another terminal, run `npm run status`. The optional install and removal commands are `npm run setup` and `npm run uninstall`. For a custom client or data directory, use `npm start -- --app "/path/to/Codex.app" --home "/path/to/.codex"`.

Run `npm test` to check the source. To build all four portable packages, run `python3 scripts/package.py` with Python 3.9 or newer. It downloads official Node.js archives, checks their pinned hashes and writes ZIPs and checksums to `dist/`.

## Compatibility and privacy

This is an independent project. It uses the Chrome DevTools Protocol (CDP) over loopback, the desktop UI and local records. These interfaces can change with desktop updates. Some fields may be missing until Codex records an event, and older history can take time to load.

Studio reads local session logs and indexes, including conversation titles and usage metadata. It uses no separate API key. Local debugging gives other processes on the computer powerful access to the client. Use a trusted machine and keep the debugging port private. Read the [privacy notes](docs/PRIVACY.md) before use.

San Studio is based on [Codex Powertools](https://github.com/gaoyang/codex-powertools/tree/v0.6.0). See the [MIT license](LICENSE) and [third-party notices](THIRD_PARTY_NOTICES.md).
