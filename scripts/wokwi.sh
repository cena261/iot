#!/bin/sh
set -eu

expected_version="0.27.1"
cli_bin="${WOKWI_CLI_BIN:-/Users/cena/bin/wokwi-cli}"

if [ ! -x "$cli_bin" ]; then
  echo "Wokwi CLI not executable: $cli_bin" >&2
  exit 1
fi

actual_version="$($cli_bin --short-version | awk '{print $1}')"
if [ "$actual_version" != "$expected_version" ]; then
  echo "Wokwi CLI $expected_version required; found $actual_version" >&2
  exit 1
fi

if [ "${1:-}" = "--short-version" ] && [ "$#" -eq 1 ]; then
  printf '%s\n' "$actual_version"
  exit 0
fi

if [ -z "${WOKWI_CLI_TOKEN:-}" ]; then
  WOKWI_CLI_TOKEN="$(security find-generic-password -a "$(id -un)" -s WOKWI_CLI_TOKEN -w)"
  export WOKWI_CLI_TOKEN
fi

exec "$cli_bin" "$@"
