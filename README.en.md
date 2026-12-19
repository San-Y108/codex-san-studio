# San Studio for Codex

[简体中文](README.md) · [Privacy](docs/PRIVACY.md) · [Licenses](THIRD_PARTY_NOTICES.md)

San Studio adds an interactive composer, five interactive companions and a live task card to Codex Desktop. It keeps the workspace and sidebar layout and uses the native editor, send and stop controls. The launcher runs in a terminal for as long as you want the enhancements.

![San Studio composer and task card with sample activity](docs/assets/hero.png)

## Try it without installing

You'll need a compatible Codex desktop client and a local conversation. If this is your first time using Codex, open it normally and create a local conversation before trying Studio.

1. Choose the release ZIP for your computer. The platform packages include Node.js 24.24.0. GitHub's source archives require a separate Node.js installation.
2. Compare the ZIP's SHA-256 digest with the corresponding entry in `SHA256SUMS.txt`. Extract the entire ZIP and open the `San-Studio` folder.
3. Save your work. If the desktop client is already running without local debugging, quit it yourself when convenient. Double-click the **Start** file for your platform. Studio launches the client or connects to an existing compatible instance.
4. **Keep the terminal open.** Open a local conversation and click the usage bar below the composer. Double-click **Status** to check the connection.

| Platform | ZIP name ends in | Start file |
| --- | --- | --- |
| Apple silicon Mac | `macos-arm64.zip` | `Start.command` |
| Intel Mac | `macos-x64.zip` | `Start.command` |
| Windows on Intel or AMD | `windows-x64.zip` | `Start.cmd` |
| Windows on Arm | `windows-arm64.zip` | `Start.cmd` |

The Apple silicon package was checked in isolation. The other three packages have not been tested on their target hardware. The launcher and some Studio controls use Chinese. Linux is currently unsupported.

If Studio detects a Codex Powertools startup entry or a window already running Powertools, it stops to avoid loading both. It leaves that installation alone.

## See what Codex is doing

- **会话 · Conversation** shows model requests, token totals and recent turns. **切换** selects another local conversation for statistics only. **恢复自动** follows the active chat again.
- **上下文 · Context** estimates free space from the most recent request. System reserves and unsent drafts may reduce the space available. **复制 /compact** only copies the command.
- **工具 · Tools** separates top-level calls from individual actions and shows recorded durations and outcomes. **查看任务浮窗** reopens the card with elapsed time, recent tools and any public plan steps. Private reasoning is never displayed.
- **额度 · Quota** uses the client's current account data when available. **外观 · Appearance** lets you toggle the companions, glass styling, home view and task card individually.

![Context and tool panels rendered with synthetic data](docs/assets/details.png)

The new-chat view summarizes all local usage or the last 30 or 7 days. Session counts exclude known subagents and count each chat once. The busiest hour uses local request times. The top model is ranked by token usage. All screenshots here use synthetic data.

![New-chat view with sample usage history](docs/assets/home.png)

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
