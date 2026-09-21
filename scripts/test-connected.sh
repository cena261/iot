#!/bin/bash
# Run the W4 Wokwi scenario with live HiveMQ uplink capture and downlink input.
set -euo pipefail

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$REPO_ROOT"
# shellcheck source=load-env.sh
. "$REPO_ROOT/scripts/load-env.sh"

device_id="${DEVICE_ID:-checkout01}"
capture_log="$REPO_ROOT/evidence/w04-mqtt-uplink.log"
serial_log="$REPO_ROOT/evidence/w04-serial.log"
pidfile="$REPO_ROOT/evidence/tmp/test-connected.pid"
mkdir -p "$REPO_ROOT/evidence/tmp"

# The pidfile lists the runner PID first, then its background jobs. If the
# runner is gone (e.g. killed with SIGKILL), stop only the leftover jobs whose
# command line is still one this script starts.
if [ -f "$pidfile" ]; then
  runner_pid="$(head -n 1 "$pidfile" | tr -d '[:space:]')"
  if [[ "$runner_pid" =~ ^[0-9]+$ ]] && kill -0 "$runner_pid" 2>/dev/null; then
    printf 'test-connected is already running (pid %s)\n' "$runner_pid" >&2
    exit 1
  fi
  while IFS= read -r stale_pid; do
    [[ "$stale_pid" =~ ^[0-9]+$ ]] || continue
    stale_command="$(ps -p "$stale_pid" -o command= 2>/dev/null || true)"
    case "$stale_command" in
      *mosquitto_sub* | *mosquitto_pub* | *test-connected.sh* | *test-firmware.sh* | *wokwi-cli*)
        kill "$stale_pid" 2>/dev/null || true ;;
    esac
  done < <(tail -n +2 "$pidfile")
  rm -f -- "$pidfile"
fi

jobs_to_stop=()
cleanup_started=0

append_process_tree() {
  local parent_pid="$1"
  local child_pid
  owned_pids+=("$parent_pid")
  while IFS= read -r child_pid; do
    if [[ "$child_pid" =~ ^[0-9]+$ ]]; then
      append_process_tree "$child_pid"
    fi
  done < <(pgrep -P "$parent_pid" 2>/dev/null || true)
}

cleanup() {
  local cleanup_status=$?
  local attempt
  local process_pid
  local still_running
  local owned_pids=()
  if [ "$cleanup_started" -eq 1 ]; then
    return "$cleanup_status"
  fi
  cleanup_started=1
  trap - INT TERM

  # Snapshot the complete trees before signalling so reparenting cannot hide
  # descendants. Only PIDs descended from jobs started by this invocation enter
  # this list.
  # "${arr[@]+...}" keeps empty arrays safe under set -u on macOS bash 3.2.
  for job_pid in ${jobs_to_stop[@]+"${jobs_to_stop[@]}"}; do
    if kill -0 "$job_pid" 2>/dev/null; then
      append_process_tree "$job_pid"
    fi
  done
  for process_pid in ${owned_pids[@]+"${owned_pids[@]}"}; do
    kill "$process_pid" 2>/dev/null || true
  done
  for attempt in {1..20}; do
    still_running=0
    for process_pid in ${owned_pids[@]+"${owned_pids[@]}"}; do
      if kill -0 "$process_pid" 2>/dev/null; then
        still_running=1
      fi
    done
    [ "$still_running" -eq 0 ] && break
    sleep 0.05
  done
  for process_pid in ${owned_pids[@]+"${owned_pids[@]}"}; do
    if kill -0 "$process_pid" 2>/dev/null; then
      kill -KILL "$process_pid" 2>/dev/null || true
    fi
  done
  for job_pid in ${jobs_to_stop[@]+"${jobs_to_stop[@]}"}; do
    wait "$job_pid" 2>/dev/null || true
  done
  for attempt in {1..20}; do
    still_running=0
    for process_pid in ${owned_pids[@]+"${owned_pids[@]}"}; do
      if kill -0 "$process_pid" 2>/dev/null; then
        still_running=1
      fi
    done
    [ "$still_running" -eq 0 ] && break
    sleep 0.05
  done
  rm -f -- "$pidfile"
  return "$cleanup_status"
}

handle_signal() {
  local signal_status="$1"
  cleanup
  trap - EXIT
  exit "$signal_status"
}
trap cleanup EXIT
trap 'handle_signal 130' INT
trap 'handle_signal 143' TERM
printf '%s\n' "$$" > "$pidfile"

mqtt_base=(-h "$HIVEMQ_HOST" -p "${HIVEMQ_PORT:-8883}"
  --cafile certs/isrgrootx1.pem -u "$HIVEMQ_TESTER_USER"
  -P "$HIVEMQ_TESTER_PASS")
command_topic="smartcheckout/$device_id/command"
display_topic="smartcheckout/$device_id/display"
: > "$capture_log"
: > "$serial_log"

# Subscribe at QoS 1 and record: delivered-qos retained topic payload.
mosquitto_sub "${mqtt_base[@]}" -q 1 -F '%q %r %t %p' \
  -t "smartcheckout/$device_id/#" > "$capture_log" &
subscriber_pid=$!
jobs_to_stop+=("$subscriber_pid")
printf '%s\n' "$subscriber_pid" >> "$pidfile"
sleep 2
# Fail before spending Wokwi minutes if the capture could not connect.
if ! kill -0 "$subscriber_pid" 2>/dev/null; then
  printf '%s\n' 'MQTT capture failed to start (check .env and network)' >&2
  exit 1
fi

publish_downlink_sequence() {
  while ! grep -q "smartcheckout/$device_id/sensor .*\"type\":\"button\"" "$capture_log"; do
    sleep 0.25
  done

  # Publish only after Confirm, with gaps for sequential Wokwi wait-serial steps.
  sleep 2
  mosquitto_pub "${mqtt_base[@]}" -q 1 -t "$command_topic" \
    -m '{"cmd":"ping"}'
  sleep 2
  mosquitto_pub "${mqtt_base[@]}" -q 1 -t "$display_topic" \
    -m '{"type":"INFO","line1":"HELLO N18","line2":"DOWNLINK OK","led":"green","beep":"ok","holdMs":1500}'
  sleep 2
  mosquitto_pub "${mqtt_base[@]}" -q 1 -t "$display_topic" \
    -m '{"type":"INFO","line1":"BAD|TEXT","line2":"PIPE","led":"off","beep":"none","holdMs":500}'
  sleep 2
  mosquitto_pub "${mqtt_base[@]}" -q 1 -t "$display_topic" \
    -m '{"type":"INFO","line1":"BAD\nTEXT","line2":"CONTROL","led":"off","beep":"none","holdMs":500}'
  sleep 2
  mosquitto_pub "${mqtt_base[@]}" -q 1 -t "$display_topic" \
    -m '{"type":"INFO","line1":"ZERO HOLD","line2":"SAFE NOW","led":"green","beep":"ok","holdMs":0}'
  sleep 2
  mosquitto_pub "${mqtt_base[@]}" -q 1 -t "$command_topic" \
    -m '{"cmd":"reconnect"}'
}
publish_downlink_sequence &
publisher_pid=$!
jobs_to_stop+=("$publisher_pid")
printf '%s\n' "$publisher_pid" >> "$pidfile"

./scripts/test-firmware.sh --timeout 150000 --serial-log \
  "$serial_log" tests/w04-connected.test.yaml &
firmware_test_pid=$!
jobs_to_stop+=("$firmware_test_pid")
printf '%s\n' "$firmware_test_pid" >> "$pidfile"
wait "$firmware_test_pid"

grep -q "^0 0 smartcheckout/$device_id/rfid " "$capture_log"
grep -q "^0 0 smartcheckout/$device_id/status .*\"online\":true" "$capture_log"
reconnect_count="$(
  LC_ALL=C awk -v token='RX|command|cmd=reconnect|' '
    {
      remaining = $0
      while ((position = index(remaining, token)) != 0) {
        count++
        remaining = substr(remaining, position + length(token))
      }
    }
    END { print count + 0 }
  ' "$serial_log"
)"
[ "$reconnect_count" -eq 1 ]
printf '%s\n' 'TEST_CONNECTED_OK'
