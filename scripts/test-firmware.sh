#!/bin/bash
# Build, lint and run one Wokwi scenario for the firmware.
# Usage: scripts/test-firmware.sh [--timeout MS] [--fail-text TEXT] [--serial-log FILE] [--clear-cart] <scenario>
#   <scenario> is relative to firmware/ (e.g. tests/w05-middleware.test.yaml).
set -euo pipefail

usage() {
  printf '%s\n' 'usage: scripts/test-firmware.sh [--timeout MS] [--fail-text TEXT] [--serial-log FILE] [--clear-cart] <scenario>' >&2
  exit 2
}

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
timeout=120000
fail_text=""
serial_log=""
scenario=""
clear_cart=0

while [ "$#" -gt 0 ]; do
  case "$1" in
    --timeout) [ "$#" -ge 2 ] || usage; timeout="$2"; shift 2 ;;
    --fail-text) [ "$#" -ge 2 ] || usage; fail_text="$2"; shift 2 ;;
    --serial-log) [ "$#" -ge 2 ] || usage; serial_log="$2"; shift 2 ;;
    --clear-cart) clear_cart=1; shift ;;
    -*) usage ;;
    *) [ -z "$scenario" ] || usage; scenario="$1"; shift ;;
  esac
done
[ -n "$scenario" ] || usage
[[ "$timeout" =~ ^[0-9]+$ ]] || usage
[ -f "$REPO_ROOT/firmware/$scenario" ] || { printf 'scenario not found: firmware/%s\n' "$scenario" >&2; exit 2; }

cd "$REPO_ROOT"
# shellcheck source=load-env.sh
. "$REPO_ROOT/scripts/load-env.sh"

.venv/bin/pio run -d firmware -e esp32dev
scripts/wokwi.sh lint --warnings-as-errors firmware

# Empty the device cart in Node-RED so the scenario starts from a known state.
if [ "$clear_cart" -eq 1 ]; then
  device_id="${DEVICE_ID:-checkout01}"
  mqtt_opts=(-h "$HIVEMQ_HOST" -p "${HIVEMQ_PORT:-8883}" --cafile certs/isrgrootx1.pem
    -u "$HIVEMQ_TESTER_USER" -P "$HIVEMQ_TESTER_PASS")
  cleared_file="$(mktemp)"
  mosquitto_sub "${mqtt_opts[@]}" -t "smartcheckout/$device_id/display" -R -C 1 -W 10 > "$cleared_file" &
  sub_pid=$!
  sleep 2
  mosquitto_pub "${mqtt_opts[@]}" -q 1 -t "smartcheckout/$device_id/request" -m '{"action":"clear"}'
  wait "$sub_pid" || true
  if ! grep -q '"CART_CLEARED"' "$cleared_file"; then
    rm -f -- "$cleared_file"
    printf '%s\n' 'CLEAR_CART_FAILED (is Node-RED running? ./scripts/middleware.sh up)' >&2
    exit 1
  fi
  rm -f -- "$cleared_file"
  printf 'CLEAR_CART_OK|device=%s\n' "$device_id"
fi

args=(. --timeout "$timeout" --scenario "$scenario")
[ -z "$fail_text" ] || args+=(--fail-text "$fail_text")
if [ -n "$serial_log" ]; then
  case "$serial_log" in
    /*) ;;
    *) serial_log="$REPO_ROOT/$serial_log" ;;
  esac
  mkdir -p "$(dirname "$serial_log")"
  args+=(--serial-log-file "$serial_log")
fi

(cd firmware && ../scripts/wokwi.sh "${args[@]}")
printf 'TEST_FIRMWARE_OK|scenario=%s\n' "$scenario"
