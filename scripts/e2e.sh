#!/bin/bash
# End-to-end run of the whole system, both directions:
#   RFID/IR/button (Wokwi ESP32) → HiveMQ → Node-RED → cart/alerts/checkout (app)
#   app "Clear Cart" request → Node-RED → HiveMQ → ESP32 → LCD/LED/buzzer
# Usage: scripts/e2e.sh [--tag NAME] [--runs N]
#   Without --tag, output goes to evidence/tmp/tmp-<timestamp>-*; a named tag
#   writes evidence/<tag>-run<k>-mqtt.jsonl, -serial.log and <tag>-lcd-checkout.png.
set -euo pipefail

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$REPO_ROOT"
# shellcheck source=load-env.sh
. "$REPO_ROOT/scripts/load-env.sh"

usage() {
  printf '%s\n' 'usage: scripts/e2e.sh [--tag NAME] [--runs N]' >&2
  exit 2
}

tag=""
runs=1
while [ "$#" -gt 0 ]; do
  case "$1" in
    --tag) [ "$#" -ge 2 ] || usage; tag="$2"; shift 2 ;;
    --runs) [ "$#" -ge 2 ] || usage; runs="$2"; shift 2 ;;
    *) usage ;;
  esac
done
[[ "$runs" =~ ^[1-9][0-9]*$ ]] || usage
if [ -z "$tag" ]; then
  tag="tmp-$(date +%Y%m%d-%H%M%S)"
  out_dir="evidence/tmp"
else
  [[ "$tag" =~ ^[a-z0-9-]+$ ]] || usage
  out_dir="evidence"
fi
mkdir -p "$out_dir" evidence/tmp
# Tracked evidence of a named tag is never overwritten; use a new tag.
if [ "$out_dir" = "evidence" ] && ls "evidence/$tag"-* >/dev/null 2>&1; then
  printf 'E2E_FAIL|stage=tag-exists|tag=%s\n' "$tag"
  exit 1
fi

device_id="${DEVICE_ID:-checkout01}"
budget_file="docs/decisions/connectivity-spike.md"
scenario="tests/w08-e2e.test.yaml"
mqtt_opts=(-h "$HIVEMQ_HOST" -p "${HIVEMQ_PORT:-8883}" --cafile certs/isrgrootx1.pem
  -u "$HIVEMQ_TESTER_USER" -P "$HIVEMQ_TESTER_PASS")
capture_pid=""
helper_pid=""

stop_helpers() {
  for pid in "$capture_pid" "$helper_pid"; do
    if [ -n "$pid" ] && kill -0 "$pid" 2>/dev/null; then
      kill "$pid" 2>/dev/null || true
      wait "$pid" 2>/dev/null || true
    fi
  done
  capture_pid=""
  helper_pid=""
}
trap stop_helpers EXIT

fail() {
  printf 'E2E_FAIL|stage=%s|%s\n' "$1" "${2:-}"
  exit 1
}

# Appends a row to the Wokwi run log and lowers WOKWI_MINUTES_LEFT by the
# wall-clock minutes the run took (rounded up).
record_run() {
  local run="$1" seconds="$2" result="$3"
  python3 - "$budget_file" "$scenario" "$tag" "$run" "$seconds" "$result" <<'PY' ||
import datetime, math, os, re, sys
path, scenario, tag, run, seconds, result = sys.argv[1:]
text = open(path, encoding='utf-8').read()
minutes = math.ceil(int(seconds) / 60)
text = re.sub(r'^WOKWI_MINUTES_LEFT=(\d+)$',
              lambda m: f'WOKWI_MINUTES_LEFT={max(0, int(m.group(1)) - minutes)}', text, count=1, flags=re.M)
head, marker, log = text.partition('## Nhật ký chạy Wokwi CLI')
lines = log.split('\n')
last = max(i for i, line in enumerate(lines) if line.startswith('| 20'))
row = f'| {datetime.date.today().isoformat()} | hiện tại | `{scenario}` (`scripts/e2e.sh`, tag `{tag}`, lần {run}) | khoảng {seconds} s | {result} |'
lines.insert(last + 1, row)
tmp = path + '.tmp'
with open(tmp, 'w', encoding='utf-8') as handle:
    handle.write(head + marker + '\n'.join(lines))
os.replace(tmp, path)
PY
    printf 'E2E_WARN|stage=budget-log|run=%s\n' "$run"
}

# Waits up to 15 s for a helper to print its ready line.
wait_ready() {
  local file="$1" word="$2"
  for _ in $(seq 1 30); do
    grep -q "$word" "$file" 2>/dev/null && return 0
    sleep 0.5
  done
  return 1
}

# --- Preflight ---
[ "$(docker inspect -f '{{.State.Running}}' n18-node-red 2>/dev/null || true)" = "true" ] ||
  fail middleware 'hint=./scripts/middleware.sh up'
sys_status="$(mosquitto_sub "${mqtt_opts[@]}" -t smartcheckout/sys/middleware/status -C 1 -W 5 2>/dev/null || true)"
SYS_STATUS="$sys_status" SELF="$NODE_RED_INSTANCE" node -e '
  let s; try { s = JSON.parse(process.env.SYS_STATUS); } catch { process.exit(1); }
  process.exit(s && s.online === true && s.instance === process.env.SELF ? 0 : 1);
' || fail foreign-middleware 'retained sys status is not this instance online'
./scripts/mqtt-smoke.sh >/dev/null || fail mqtt
# A short abandoned-cart timeout (used for a week-7 screenshot) would clear the
# cart in the middle of the scenario.
idle_s="$(docker exec n18-node-red sh -c 'echo "${CART_IDLE_TIMEOUT_S:-300}"' 2>/dev/null || true)"
[[ "$idle_s" =~ ^[0-9]+$ ]] && [ "$idle_s" -ge 120 ] ||
  fail middleware-config "CART_IDLE_TIMEOUT_S=${idle_s:-unknown}|hint=./scripts/middleware.sh down && ./scripts/middleware.sh up"
minutes_left="$(grep -E '^WOKWI_MINUTES_LEFT=[0-9]+$' "$budget_file" | head -n 1 | cut -d= -f2 || true)"
if [ -z "$minutes_left" ] || [ "$minutes_left" -lt $((runs * 3)) ]; then
  fail wokwi-budget "left=${minutes_left:-unknown}|need=$((runs * 3))"
fi

lwt_line="\"topic\":\"smartcheckout/$device_id/status\",\"retain\":false,\"payload\":{\"deviceId\":\"$device_id\",\"online\":false}"

for run in $(seq 1 "$runs"); do
  prefix="$out_dir/$tag-run$run"
  capture="$prefix-mqtt.jsonl"
  serial="$prefix-serial.log"
  wokwi_out="evidence/tmp/$tag-run$run-wokwi.txt"

  # Helper output stays in evidence/tmp: a connection error could name the broker host.
  capture_out="evidence/tmp/$tag-run$run-capture.txt"
  remote_out="evidence/tmp/$tag-run$run-remote.txt"
  node --env-file=.env tests/e2e/capture-mqtt.mjs "$capture" 900 > "$capture_out" 2>&1 &
  capture_pid=$!
  wait_ready "$capture_out" CAPTURE_READY || fail capture "run=$run|log=$capture_out"
  node --env-file=.env tests/e2e/remote-clear-after-checkout.mjs 600 > "$remote_out" 2>&1 &
  helper_pid=$!
  wait_ready "$remote_out" REMOTE_CLEAR_READY || fail remote-helper "run=$run|log=$remote_out"

  started=$(date +%s)
  scenario_ok=1
  # The scenario needs about 20 s of simulated time; 60 s bounds what a stuck
  # run can cost in Wokwi minutes.
  ./scripts/test-firmware.sh --clear-cart --timeout 60000 --serial-log "$serial" "$scenario" > "$wokwi_out" 2>&1 || scenario_ok=0
  seconds=$(( $(date +%s) - started ))

  # The broker publishes the device's LWT once the simulation is gone.
  lines_at_end=$(wc -l < "$capture" | tr -d ' ')
  for _ in $(seq 1 45); do
    tail -n +"$((lines_at_end + 1))" "$capture" | grep -qF "$lwt_line" && break
    sleep 1
  done
  stop_helpers

  if [ "$scenario_ok" -ne 1 ]; then
    record_run "$run" "$seconds" 'không đạt: scenario'
    tail -n 5 "$wokwi_out"
    fail scenario "run=$run|log=$wokwi_out"
  fi
  if ! node tests/e2e/assert-e2e-log.mjs "$capture" "$serial"; then
    record_run "$run" "$seconds" 'không đạt: kiểm tra log'
    fail assert "run=$run"
  fi
  record_run "$run" "$seconds" 'đạt'
  if [ -s evidence/tmp/e2e-lcd-checkout.png ]; then
    mv evidence/tmp/e2e-lcd-checkout.png "$out_dir/$tag-lcd-checkout.png"
  fi
  printf 'E2E_RUN_OK|run=%s|seconds=%s\n' "$run" "$seconds"
done

printf 'E2E_OK|tag=%s|runs=%s\n' "$tag" "$runs"
