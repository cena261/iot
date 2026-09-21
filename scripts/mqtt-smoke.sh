#!/bin/bash
# Loopback pub/sub against HiveMQ Cloud over TLS with the tester credential.
# Prints MQTT_SMOKE_OK on success, MQTT_SMOKE_FAIL (exit 1) otherwise.
set -euo pipefail

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$REPO_ROOT"
# shellcheck source=load-env.sh
. "$REPO_ROOT/scripts/load-env.sh"

topic="smartcheckout/smoke/$(date +%s)"
tmpfile="$(mktemp)"
trap 'rm -f -- "$tmpfile"' EXIT
opts=(-h "$HIVEMQ_HOST" -p "${HIVEMQ_PORT:-8883}" --cafile certs/isrgrootx1.pem
  -u "$HIVEMQ_TESTER_USER" -P "$HIVEMQ_TESTER_PASS" -t "$topic")

mosquitto_sub "${opts[@]}" -C 1 -W 15 > "$tmpfile" &
sub_pid=$!
sleep 2
mosquitto_pub "${opts[@]}" -m smoke-ok || true
wait "$sub_pid" || true

if grep -qx 'smoke-ok' "$tmpfile"; then
  printf '%s\n' 'MQTT_SMOKE_OK'
else
  printf '%s\n' 'MQTT_SMOKE_FAIL'
  exit 1
fi
