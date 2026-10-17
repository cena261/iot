#!/bin/bash
# Build and run the analytics web app on the fixed port 3018.
# Usage: scripts/web.sh build|dev|start|stop
# A busy port is reported, never worked around with another port: stop the old
# server first. Port 3018 belongs to this project, so stop acts on its owner.
set -euo pipefail

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$REPO_ROOT"
# shellcheck source=load-env.sh
. "$REPO_ROOT/scripts/load-env.sh"

PORT=3018

usage() {
  printf '%s\n' 'usage: scripts/web.sh build|dev|start|stop' >&2
  exit 2
}

[ "$#" -eq 1 ] || usage

case "$1" in
  build)
    npm --prefix "$REPO_ROOT/web" run build
    ;;
  dev | start)
    pids="$(lsof -ti "tcp:$PORT" || true)"
    if [ -n "$pids" ]; then
      printf 'WEB_PORT_BUSY|pid=%s\n' "$(printf '%s' "$pids" | tr '\n' ',' | sed 's/,$//')"
      exit 1
    fi
    # exec: the tracked PID is the Next.js server itself, not an npm wrapper.
    exec "$REPO_ROOT/web/node_modules/.bin/next" "$1" -H 127.0.0.1 -p "$PORT" "$REPO_ROOT/web"
    ;;
  stop)
    pids="$(lsof -ti "tcp:$PORT" || true)"
    if [ -n "$pids" ]; then
      # shellcheck disable=SC2086
      kill $pids 2>/dev/null || true
      for _ in $(seq 1 20); do
        [ -z "$(lsof -ti "tcp:$PORT" || true)" ] && break
        sleep 0.5
      done
      survivors="$(lsof -ti "tcp:$PORT" || true)"
      # shellcheck disable=SC2086
      [ -z "$survivors" ] || kill -9 $survivors 2>/dev/null || true
    fi
    printf '%s\n' 'WEB_STOPPED'
    ;;
  *) usage ;;
esac
