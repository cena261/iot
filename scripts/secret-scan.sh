#!/bin/bash
# Value-based secret scan over the git index (tracked + staged files).
# Fails if a .env file is tracked/staged, if any secret value from .env appears
# in an indexed file (including inside .docx/.pptx), or if a Wokwi token leaks.
# Prints only SECRET_SCAN_FAIL|key=<KEY>|file=<path> per hit, never the value.
set -euo pipefail

REPO_ROOT="$(git rev-parse --show-toplevel)"
cd "$REPO_ROOT"
env_file="${SECRET_SCAN_ENV_FILE:-$REPO_ROOT/.env}"
failures=0
keys=()
values=()

fail() {
  printf 'SECRET_SCAN_FAIL|key=%s|file=%s\n' "$1" "$2"
  failures=$((failures + 1))
}

# Runs git grep over the index; exit 1 means "no match", anything higher is a
# scanner error and fails the scan instead of being mistaken for a clean result.
grep_index() {
  local label="$1" out rc
  shift
  out="$(git grep --cached -l "$@" 2>/dev/null)" && rc=0 || rc=$?
  if [ "$rc" -gt 1 ]; then
    fail SCANNER_ERROR "git-grep:$label"
    return
  fi
  while IFS= read -r path; do
    if [ -n "$path" ]; then fail "$label" "$path"; fi
  done <<< "$out"
}

is_scanned_key() {
  case "$1" in
    *_PASS | *_HASH | *_SECRET | *_TOKEN | *_DATABASE_URL) return 0 ;;
    HIVEMQ_HOST | DASHBOARD_USER | TELEGRAM_CHAT_ID) return 0 ;;
  esac
  return 1
}

# 1. No .env file (other than .env.example) may be tracked or staged.
while IFS= read -r path; do
  [ -n "$path" ] || continue
  base="${path##*/}"
  [ "$base" = ".env.example" ] && continue
  fail ENV_FILE "$path"
done < <({ git ls-files; git diff --cached --name-only --diff-filter=ACMR; } | sort -u | grep -E '(^|/)\.env($|\.)' || true)

# 2. Collect secret values from the env file (parsed, never sourced or exported).
if [ -e "$env_file" ]; then
  while IFS= read -r line || [ -n "$line" ]; do
    line="${line%$'\r'}"
    case "$line" in '' | '#'*) continue ;; *=*) ;; *) continue ;; esac
    key="${line%%=*}"
    value="${line#*=}"
    case "$value" in
      \'*\') value="${value#\'}"; value="${value%\'}" ;;
      \"*\") value="${value#\"}"; value="${value%\"}" ;;
    esac
    is_scanned_key "$key" || continue
    [ "${#value}" -ge 6 ] || continue
    keys+=("$key")
    values+=("$value")
    # A database URL's password can leak on its own, outside the full URL.
    case "$key" in
      *_DATABASE_URL)
        password="${value#*://}"; password="${password%%@*}"
        case "$password" in
          *:*) password="${password#*:}"
            if [ "${#password}" -ge 6 ]; then keys+=("${key}_PASSWORD"); values+=("$password"); fi ;;
        esac
        ;;
    esac
  done < "$env_file"
fi

# 3. Wokwi token from Keychain (skipped when absent).
wokwi_token="$(security find-generic-password -a "$(id -un)" -s WOKWI_CLI_TOKEN -w 2>/dev/null || true)"
if [ -n "$wokwi_token" ]; then
  keys+=("WOKWI_CLI_TOKEN")
  values+=("$wokwi_token")
fi
unset wokwi_token

for i in "${!values[@]}"; do
  grep_index "${keys[$i]}" -F -- "${values[$i]}"
done

grep_index WOKWI_TOKEN_PATTERN -E 'wok_[[:alnum:]]{20,}'

# 4. Office documents: search the unzipped XML of indexed .docx/.pptx files.
if [ "${#values[@]}" -gt 0 ]; then
  while IFS= read -r path; do
    [ -n "$path" ] || continue
    tmp_dir="$(mktemp -d)"
    if git show ":$path" > "$tmp_dir/doc.zip" 2>/dev/null && unzip -q -o "$tmp_dir/doc.zip" -d "$tmp_dir/x" 2>/dev/null; then
      for i in "${!values[@]}"; do
        if grep -rlqF -- "${values[$i]}" "$tmp_dir/x" 2>/dev/null; then
          fail "${keys[$i]}" "$path"
        fi
      done
    fi
    rm -rf -- "$tmp_dir"
  done < <(git ls-files --cached -- '*.docx' '*.pptx')
fi

if [ "$failures" -gt 0 ]; then
  exit 1
fi
printf '%s\n' 'SECRET_SCAN_OK'
