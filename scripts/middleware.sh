#!/bin/bash
# Manage the Node-RED middleware container.
# Usage: scripts/middleware.sh up|down|logs|status
# Only one Node-RED instance may serve the shared HiveMQ cluster: `up` refuses
# to start when the retained sys status reports another instance online.
set -euo pipefail

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$REPO_ROOT"
# shellcheck source=load-env.sh
. "$REPO_ROOT/scripts/load-env.sh"

compose=(docker compose --env-file "$REPO_ROOT/.env" -f "$REPO_ROOT/middleware/docker-compose.yml")
sys_topic="smartcheckout/sys/middleware/status"

usage() {
  printf '%s\n' 'usage: scripts/middleware.sh up|down|logs|status' >&2
  exit 2
}

# Prints the instance name of another online middleware, or nothing.
# Fails (return 1) when the broker cannot be checked, so `up` never starts blind.
other_online_instance() {
  local retained rc=0
  retained="$(mosquitto_sub -h "$HIVEMQ_HOST" -p "${HIVEMQ_PORT:-8883}" \
    --cafile certs/isrgrootx1.pem -u "$HIVEMQ_TESTER_USER" -P "$HIVEMQ_TESTER_PASS" \
    -t "$sys_topic" -C 1 -W 5 2>/dev/null)" || rc=$?
  # 27 = timed out: no retained status, so no other instance has announced itself.
  [ "$rc" -eq 27 ] && return 0
  [ "$rc" -eq 0 ] || return 1
  RETAINED="$retained" SELF="$NODE_RED_INSTANCE" node -e '
    let status;
    try { status = JSON.parse(process.env.RETAINED); } catch { process.exit(0); }
    if (status && status.online === true && status.instance && status.instance !== process.env.SELF) {
      console.log(status.instance);
    }
  '
}

[ "$#" -eq 1 ] || usage
case "$1" in
  up)
    [ -n "${NODE_RED_INSTANCE:-}" ] || { printf '%s\n' 'NODE_RED_INSTANCE missing in .env' >&2; exit 1; }
    if [ -n "$("${compose[@]}" ps -q node-red 2>/dev/null)" ] &&
      [ "$(docker inspect -f '{{.State.Running}}' n18-node-red 2>/dev/null)" = "true" ]; then
      printf '%s\n' 'MIDDLEWARE_ALREADY_RUNNING'
      exit 0
    fi
    if ! other="$(other_online_instance)"; then
      printf '%s\n' 'MIDDLEWARE_REFUSED|reason=cannot-check-broker|' >&2
      exit 1
    fi
    if [ -n "$other" ]; then
      printf 'MIDDLEWARE_REFUSED|online_instance=%s|\n' "$other" >&2
      exit 1
    fi
    "${compose[@]}" up -d --build
    printf '%s\n' 'MIDDLEWARE_UP'
    ;;
  down)
    "${compose[@]}" down
    printf '%s\n' 'MIDDLEWARE_DOWN'
    ;;
  logs)
    "${compose[@]}" logs --no-color node-red
    ;;
  status)
    "${compose[@]}" ps
    ;;
  *)
    usage
    ;;
esac
