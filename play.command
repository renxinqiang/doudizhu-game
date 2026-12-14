#!/bin/bash
# 锦绣斗地主 — macOS 一键启动脚本
set -e

DIR="$(cd "$(dirname "$0")" && pwd)"
TARGET="$DIR/index.html"

if [ ! -f "$TARGET" ]; then
  echo "未找到游戏入口文件: $TARGET"
  exit 1
fi

echo "正在启动「锦绣斗地主」..."
if [ "${1:-}" = "--serve" ] && command -v python3 >/dev/null 2>&1; then
  PORT="${PORT:-8765}"
  echo "本地服务地址: http://127.0.0.1:${PORT}/"
  (sleep 1 && open "http://127.0.0.1:${PORT}/") &
  cd "$DIR"
  exec python3 -m http.server "$PORT" --bind 127.0.0.1
else
  open "$TARGET"
fi
