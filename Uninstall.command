#!/bin/sh
# macOS Finder launch, or run from a terminal. No administrator rights needed.
cd -P -- "$(dirname -- "$0")" || exit 1
export PATH="/opt/homebrew/bin:/usr/local/bin:$PATH"
if [ -d runtime ]; then
  NODE=./runtime/node
else
  NODE=$(command -v node)
fi
if [ -z "$NODE" ] || [ ! -x "$NODE" ]; then
  echo "未找到 Node。请完整解压匹配 CPU 的发行包，或使用 Node 24 运行源码。"
  exit 1
fi
"$NODE" ./desktop/agent.mjs uninstall "$@"
result=$?
if [ -t 0 ]; then
  printf '\n按回车键关闭此窗口…'
  read -r finish
fi
exit "$result"
