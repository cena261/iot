#!/bin/sh
# Installs the pre-commit hook that runs the secret scan before every commit.
set -eu
hook_dir="$(git rev-parse --git-path hooks)"
mkdir -p "$hook_dir"
cat > "$hook_dir/pre-commit" <<'HOOK'
#!/bin/sh
exec "$(git rev-parse --show-toplevel)/scripts/secret-scan.sh"
HOOK
chmod +x "$hook_dir/pre-commit"
printf '%s\n' 'HOOKS_INSTALLED'
