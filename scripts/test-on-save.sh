#!/bin/sh
# test-on-save: run the core unit tests after the agent saves a source file.
#
# Started by the hook in .kiro/hooks/test-on-save.json (a PostToolUse hook on
# the file-writing tools). Kiro passes the tool call as JSON on standard input.
# This script finds the saved path in it, and:
#
#   - runs `vitest --run core` when the path is a TypeScript source file under
#     core/, apps/ or src/ (tests included), or when no path can be found
#     (it cannot tell, so it checks to be safe);
#   - does nothing for anything else (specs, README, CSS, images, config).
#
# Everything it does is appended to node_modules/.cache/labelforge/test-on-save.log
# (ignored by git), so a run can always be checked afterwards.
#
# Exit code: 0 when the tests pass or were not needed, 1 when they fail. A
# failure prints the end of the test output on stderr so the agent sees it.
#
# For tests and demos:
#   TEST_ON_SAVE_DRY_RUN=1  say what would run, without running vitest
#   TEST_ON_SAVE_LOG=path   write the log somewhere else

set -u

root=$(cd "$(dirname "$0")/.." && pwd) || exit 0
cd "$root" || exit 0

payload=$(cat 2>/dev/null || true)
log="${TEST_ON_SAVE_LOG:-node_modules/.cache/labelforge/test-on-save.log}"
mkdir -p "$(dirname "$log")" 2>/dev/null || true
# Keep the log small: start again once it passes 200 KB.
if [ -f "$log" ] && [ "$(wc -c <"$log")" -gt 200000 ]; then : >"$log"; fi
stamp=$(date -u +%Y-%m-%dT%H:%M:%SZ)

note() { printf '%s\n' "$*" >>"$log"; }

# The saved file(s): every "path"-style value in the hook input.
paths=$(printf '%s' "$payload" |
  grep -oE '"(path|file_path|filePath|targetFile)"[[:space:]]*:[[:space:]]*"[^"]+"' |
  sed -E 's/^[^:]*:[[:space:]]*"([^"]+)"$/\1/')

source_files() {
  printf '%s\n' "$paths" |
    grep -Ev '(^|/)node_modules/' |
    grep -E '(^|/)(core|apps|src)/.*\.(ts|tsx)$'
}

if [ -z "$paths" ]; then
  why="no saved path in the hook input, so checking to be safe"
elif matched=$(source_files | head -n 1) && [ -n "$matched" ]; then
  why="source file saved: $matched"
else
  note "=== $stamp test-on-save: skipped, not a source file: $(printf '%s' "$paths" | tr '\n' ' ')"
  echo "test-on-save: skipped (not a source file)"
  exit 0
fi

note "=== $stamp test-on-save: $why"

if [ "${TEST_ON_SAVE_DRY_RUN:-}" = 1 ]; then
  note "(dry run) would run: npx vitest --run core/"
  echo "test-on-save: dry run, would run the core unit tests ($why)"
  exit 0
fi

out=$(NO_COLOR=1 npx vitest --run core/ 2>&1)
code=$?
printf '%s\n' "$out" | tail -n 30 >>"$log"
note "--- exit code $code"

summary=$(printf '%s\n' "$out" | grep -E '^ *Tests ' | tail -n 1 | sed -E 's/^ +//')
if [ "$code" -eq 0 ]; then
  echo "test-on-save: core unit tests passed (${summary:-no summary line})"
  exit 0
fi

echo "test-on-save: core unit tests FAILED after saving ${matched:-a file}" >&2
printf '%s\n' "$out" | tail -n 30 >&2
exit 1
