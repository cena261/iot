# shellcheck shell=sh
# Sourced helper: parses (never sources) the project .env and exports its keys.
# Usage: . scripts/load-env.sh   (ENV_FILE overrides the default path)
# Values are never printed. Rejected lines print ENV_INVALID|key=<KEY> and return 1.

if [ -z "${REPO_ROOT:-}" ]; then
  _le_src="${BASH_SOURCE:-$0}"
  case "$_le_src" in
    */load-env.sh) REPO_ROOT="$(cd "$(dirname "$_le_src")/.." && pwd)" ;;
    *) REPO_ROOT="$(git rev-parse --show-toplevel 2>/dev/null || pwd)" ;;
  esac
  unset _le_src
fi
export REPO_ROOT

_le_file="${ENV_FILE:-$REPO_ROOT/.env}"
_le_status=0
if [ -e "$_le_file" ]; then
  while IFS= read -r _le_line || [ -n "$_le_line" ]; do
    _le_line="${_le_line%"$(printf '\r')"}"
    case "$_le_line" in
      '' | '#'*) continue ;;
      *=*) ;;
      *) printf 'ENV_INVALID|key=%s\n' "(no '=')"; _le_status=1; break ;;
    esac
    _le_key="${_le_line%%=*}"
    _le_value="${_le_line#*=}"
    case "$_le_value" in
      \'*\') _le_value="${_le_value#\'}"; _le_value="${_le_value%\'}" ;;
      \"*\") _le_value="${_le_value#\"}"; _le_value="${_le_value%\"}" ;;
    esac
    if ! printf '%s' "$_le_key" | grep -Eq '^[A-Z][A-Z0-9_]*$'; then
      printf 'ENV_INVALID|key=%s\n' "(malformed)"; _le_status=1; break
    fi
    case "$_le_value" in
      *'`'* | *'"'* | *'\'*) printf 'ENV_INVALID|key=%s\n' "$_le_key"; _le_status=1; break ;;
    esac
    case "$_le_key" in
      *_HASH) ;;
      *)
        case "$_le_value" in
          *'$'* | *' '*) printf 'ENV_INVALID|key=%s\n' "$_le_key"; _le_status=1; break ;;
        esac
        ;;
    esac
    export "$_le_key=$_le_value"
  done < "$_le_file"
fi
unset _le_file _le_line _le_key _le_value
if [ "$_le_status" -ne 0 ]; then
  unset _le_status
  return 1
fi
unset _le_status
