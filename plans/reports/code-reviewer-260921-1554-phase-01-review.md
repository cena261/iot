# Code Review: Phase 1 (week-03 staged changes)

## Scope
- Staged diff on `week-03`: 32 files, +2663 lines (`.DS_Store` deleted from the index)
- Reviewed: `.gitignore`, `.env.example`, `scripts/*.sh`, `firmware/**`, `README.md`, `docs/project-scope.md`, `docs/weekly/week-03.md` against `plans/260921-0822-smart-checkout-final/phase-01-start.md`
- Empirical checks: `bash -n` on every script, `dash -n`, `load-env.sh` sourced from `/bin/sh`, dash, zsh and bash (including `set -euo pipefail`, CRLF, values containing `=`, readonly keys, a different cwd), `secret-scan.sh` run in a throwaway scratch repo (no Keychain token, empty arrays, docx, value starting with a dash, nested `.env`), `git check-ignore` probes, and a real `./scripts/secret-scan.sh` run (`SECRET_SCAN_OK`)
- Not re-run: PlatformIO build and the Wokwi scenario (the implementer already verified both, and Wokwi minutes are limited)

## Overall assessment
Phase 1 matches the spec. The firmware files match the source byte for byte. The scenario differs only in the `save-to` line. `wokwi.sh` is identical to the source. The `.gitignore` matches the specified list and order exactly. The script interfaces match the spec. I found no secrets in the staged content: the only hits for `password` or `hivemq.cloud` are placeholders under `plans/reports/`. I found no Critical or High defects. The Medium findings are a defect in the spec's `.gitignore` list and a way secret values can be seen in the process list.

## Critical
None.

## High
None.

## Medium

1. **`.gitignore:23` `!evidence/**` re-includes everything under `evidence/`, including `.DS_Store`, `.env` and `*token*`/`*secret*` files.** Verified with `git check-ignore`: `evidence/.DS_Store`, `evidence/.env` and `evidence/hivemq-token.txt` are all trackable. Failure scenario: someone opens `evidence/` in Finder, macOS creates `evidence/.DS_Store`, and the next `git add -A` (the Task 1.6 step) commits it. This is the same file the phase just untracked. `evidence/.env` is still caught by `secret-scan.sh` step 1. A token file is caught only if its value is also in `.env` or the Keychain. This comes from the spec's exact line order, not from the implementation. Fix (needs the lead to approve a spec change): add `evidence/**/.DS_Store`, `evidence/**/.env*` and `evidence/**/*token*` after line 24, or move `!evidence/**` to directly after `*.log`.

2. **`scripts/secret-scan.sh:65` and `:79` pass each secret value (including the Wokwi Keychain token) as a command-line argument** to `git grep` and `grep`. For the length of each call, the value is visible to any local user through `ps -ww`. This undercuts the "values never printed" rule. Fix: stream the pattern on stdin with `printf '%s\n' "${values[$i]}" | git grep --cached -F -l -f -`. I verified this works on git 2.39.5. For the office step, write the patterns to a mode-600 `mktemp` file and use `grep -rlF -f`.

## Low

3. **`secret-scan.sh:65,70` fails open.** Because of `2>/dev/null || true`, a `git grep` error (exit 128, for example from a corrupt index or an unreadable object) looks the same as "no match", and the scan prints `SECRET_SCAN_OK`. Fix: record `rc=$?` and treat any value other than 0 or 1 as `SECRET_SCAN_FAIL|key=SCAN_ERROR|file=-`.

4. **`load-env.sh:6-14` can load the wrong `.env`.**
   - If `REPO_ROOT` is already set in the caller's environment, the script uses it as is. For example, `REPO_ROOT=/tmp/other` loaded `/tmp/other/.env`.
   - When the script is sourced by dash from outside the repo, `$0` is `dash` and `git rev-parse` fails, so it falls back to `pwd`. Verified: with cwd `/tmp`, `REPO_ROOT=/tmp`.

   Either way, the script silently parses a different `.env` and exports the wrong `REPO_ROOT` to child processes. macOS `/bin/sh` is bash in POSIX mode, where `BASH_SOURCE` resolves correctly, so this does not affect the documented paths.

5. **`load-env.sh:46` accepts any uppercase key.** `PATH`, `IFS`, `REPO_ROOT`, `WOKWI_CLI_BIN` and `ENV_FILE` can all be overridden from `.env`:
   - `PATH=/nonexistent` made `ls: command not found` in the caller.
   - `WOKWI_CLI_BIN` would make `wokwi.sh` exec a different binary with the token exported.
   - A readonly key such as `UID=1` aborts a `set -e` caller with a raw bash error and no `ENV_INVALID` line.

   `.env` is a local, user-owned file, so this is hardening rather than a vulnerability. Suggested fix: reject a small denylist (`PATH IFS REPO_ROOT ENV_FILE WOKWI_CLI_BIN HOME SHELL`) with `ENV_INVALID|key=<KEY>`.

6. **`load-env.sh:24,33,36-42` leaves a partial export behind.** Lines before a rejected line are already exported when the script returns 1. Verified: `OK_KEY` was set after the `BAD_PASS` rejection. `test-firmware.sh` aborts under `set -e`, so this does not matter there. A caller that uses `. load-env.sh || true` would continue with half an environment. At minimum, document this in the header comment.

7. **`load-env.sh:32` starts a `printf | grep` pipeline for every line.** Besides the fork cost, under a `pipefail` caller a SIGPIPE on `printf` would be reported as `(malformed)`. This is theoretical for short keys. The pure-POSIX alternative is `case "$_le_key" in [A-Z]*) ;; *) bad;; esac` plus `case "$_le_key" in *[!A-Z0-9_]*) bad;; esac`.

8. **`secret-scan.sh:72-86` skips `.xlsx`.** `Danh_sach_58_de_tai_IoT_Ke_hoach_10_tuan_60h.xlsx` is tracked. Its zipped XML is not searched, so a value pasted into the workbook would not be found. The spec only lists docx and pptx; I recommend adding `'*.xlsx'`. The file pattern is also case-sensitive, so `*.DOCX` is missed too.

9. **Office hits are reported twice.** A stored (uncompressed) docx is flagged by both the `git grep` step and the unzip step. Cosmetic.

10. **The pre-commit hook blocks commits on branches without `scripts/secret-scan.sh`.** The hook in `.git/hooks` applies to every branch, including current `main`, and `exec` fails with "not found". `install-hooks.sh` also overwrites any existing `pre-commit` without a backup. Acceptable for now; mention it in the README or check `[ -x ]` in the hook.

11. **Docs accuracy (`docs/weekly/week-03.md`).**
    - Line 35 says each row is verified by `wait-serial`/`expect-pin`. However, the "beep 1600 Hz / 450 Hz" (lines 39 and 43) and "LCD CHECKOUT OK" (line 44) outputs are not asserted by the scenario; the LCD is only captured as a screenshot. The rows are still marked "Đạt" (passed). Fix: mark these as "quan sát thủ công / ảnh" (manual observation / screenshot).
    - Lines 67-75, state machine: `Feedback` is not a blocking state in the firmware. `loop()` keeps reading RFID and the button while LEDs are lit, and only `CheckoutView` blocks input. A note would prevent a TC question in the report.
    - `README.md:53` says Wokwi tokens are caught "kể cả trong .docx/.pptx" (including inside .docx/.pptx). Only the Keychain token value is searched in office files; the `wok_…` regex is not.

    Everything else matches `main.cpp` and the scenario: pins 5/16(RX2)/18/19/23/21/22/25/26/27/32, LCD address `0x27`, 2000/50/1500 ms, 700 ms for success and duplicate, 900 ms for unknown, empty cart and full cart, 1600 Hz/120 ms, 450 Hz/280 ms, 5 cart rows, 8 UID stamps, the catalog (UIDs, SKUs, prices), the AC totals (10000/22000/34000, then 8000/15000/20000 after reset), and `CHECKOUT_CONFIRMED|total=34000|totalQty=3|distinctItems=2`.

## Verified OK (spec checklist)
- test-firmware.sh:
  - Options: `--timeout` (default 120000, numeric check), `--fail-text`, `--serial-log` (converted to an absolute path, parent directory created), `--clear-cart` (prints `CLEAR_CART_UNSUPPORTED`, exits 2).
  - Usage errors exit 2. Prints `TEST_FIRMWARE_OK|scenario=`. No `set -x`.
  - Runs in this order: load-env, then `pio run`, then `wokwi.sh lint --warnings-as-errors firmware`, then `cd firmware && ../scripts/wokwi.sh .`.
- load-env.sh:
  - Works under `/bin/sh`, dash, zsh and bash, including under `set -euo pipefail`. A rejected line gives `ENV_INVALID|key=BAD_PASS` and rc 1, and the caller exits.
  - Parsing: CRLF is stripped, values keep inner `=` (`x=y=z`), a last line without a trailing newline is read, and one pair of quotes is stripped.
  - A `_HASH` value may contain `$` and spaces. Backtick, `"` and `\` are rejected. `$` and spaces are rejected for other keys.
  - No `_le_*` variables leak. Lines without `=` or with malformed keys print a placeholder, never the line content.
- secret-scan.sh:
  - bash 3.2 with `set -u`: `"${!values[@]}"` on an empty array is safe (verified). `"${values[@]}"` is never expanded. `[ -n ] && fail` as the last loop command does not trigger errexit (verified).
  - A value starting with `-` is matched correctly after `--`. Nested `.env` and force-staged `.env.local` are caught, and `.env.example` is allowed.
  - A missing Keychain entry or missing `security` binary is skipped cleanly. The docx unzip path finds the value. Only `key`/`file` are printed.
- install-hooks.sh: content matches the spec exactly. It respects `core.hooksPath` (via `--git-path hooks`), and the installed hook is present and executable.
- No secrets or tokens in the staged content. All scripts pass `bash -n`, and the POSIX scripts pass `dash -n`. shellcheck is not installed, so no lint was run.

## Recommended actions
1. Lead decision: amend the spec's `.gitignore` list so `!evidence/**` does not re-include `.DS_Store`, `.env*` and `*token*` (Medium 1).
2. Switch secret patterns to stdin (`-f -`) or a 600 temp file (Medium 2).
3. Make the scan fail closed on `git grep` rc ≥ 2 (Low 3).
4. Fix the three doc wording points (Low 11).
5. Optional hardening: Low 4–10.

## Unresolved questions
- Should `*.xlsx` be added to the office scan, given that the workbook is tracked?
- May the `.gitignore` order deviate from the spec's "exactly these lines, in this order" to close Medium 1?
