#!/usr/bin/env bash
set -euo pipefail

# Reproducible desktop benchmark protocol for markman.md (T019 / T024 / SC-004).
# Generates a 1,000-note fixture (>= 5,000 wikilinks, ~500 words/note) and measures
# >= 5 independent startup and process-tree RSS samples, reporting median and range.

RUNS="${RUNS:-5}"
FIXTURE_DIR="${FIXTURE_DIR:-/tmp/markman-bench-1000}"
MARKMAN_BIN="${MARKMAN_BIN:-./target/release/markman_app}"
ELECTRON_BIN="${ELECTRON_BIN:-$(command -v code || command -v obsidian || true)}"
READY_TIMEOUT_MS="${READY_TIMEOUT_MS:-15000}"
SETTLE_SECS="${SETTLE_SECS:-3}"

generate_fixture() {
  rm -rf "$FIXTURE_DIR"
  mkdir -p "$FIXTURE_DIR"
  python3 - "$FIXTURE_DIR" <<'PY'
import os, sys
root = sys.argv[1]
words = " ".join(["benchmark"] * 490)
for i in range(1000):
    links = " ".join(f"[[note-{(i + j) % 1000:04d}]]" for j in range(1, 6))
    content = (
        f"---\nstatus: bench\nindex: {i}\ntags: [\"bench\"]\n---\n"
        f"# Note {i:04d}\n\n{links}\n\n{words}\n"
    )
    with open(os.path.join(root, f"note-{i:04d}.md"), "w", encoding="utf-8") as f:
        f.write(content)
print(f"Generated 1000 notes in {root}")
PY
}

tree_pids() {
  local root_pid="$1"
  python3 - "$root_pid" <<'PY'
import subprocess, sys
root = int(sys.argv[1])
out = subprocess.check_output(["ps", "-eo", "pid=,ppid="], text=True)
children = {}
for line in out.splitlines():
    parts = line.split()
    if len(parts) != 2:
        continue
    pid, ppid = map(int, parts)
    children.setdefault(ppid, []).append(pid)
stack = [root]
seen = set()
ordered = []
while stack:
    p = stack.pop()
    if p in seen:
        continue
    seen.add(p)
    ordered.append(str(p))
    stack.extend(children.get(p, []))
print(" ".join(ordered))
PY
}

tree_rss_mb() {
  local root_pid="$1"
  python3 - "$root_pid" <<'PY'
import subprocess, sys
root = int(sys.argv[1])
out = subprocess.check_output(["ps", "-eo", "pid=,ppid=,rss="], text=True)
children = {}
rss = {}
for line in out.splitlines():
    parts = line.split()
    if len(parts) != 3:
        continue
    pid, ppid, kb = map(int, parts)
    children.setdefault(ppid, []).append(pid)
    rss[pid] = kb

stack = [root]
seen = set()
total_kb = 0
while stack:
    p = stack.pop()
    if p in seen:
        continue
    seen.add(p)
    total_kb += rss.get(p, 0)
    stack.extend(children.get(p, []))
print(f"{total_kb / 1024.0:.2f}")
PY
}

summarize_series() {
  local unit="$1"
  shift
  python3 - "$unit" "$@" <<'PY'
import statistics, sys
unit = sys.argv[1]
vals = [float(x) for x in sys.argv[2:]]
med = statistics.median(vals)
lo, hi = min(vals), max(vals)
if unit == "ms":
    print(f"{med:.0f} ({lo:.0f}-{hi:.0f}) ms")
else:
    print(f"{med:.2f} ({lo:.2f}-{hi:.2f}) {unit}")
PY
}

detect_window_ready() {
  local root_pid="$1"
  local t0="$2"
  local method="process-tree-fallback"
  while true; do
    if ! kill -0 "$root_pid" 2>/dev/null; then
      return 1
    fi
    local now elapsed
    now=$(date +%s%3N)
    elapsed=$((now - t0))
    if (( elapsed >= READY_TIMEOUT_MS )); then
      echo "${elapsed}:${method}-timeout"
      return 0
    fi
    if command -v xdotool >/dev/null 2>&1 && [[ -n "${DISPLAY:-}" ]]; then
      method="xdotool"
      for p in $(tree_pids "$root_pid"); do
        if xdotool search --onlyvisible --pid "$p" >/dev/null 2>&1; then
          echo "${elapsed}:${method}"
          return 0
        fi
      done
    elif command -v wmctrl >/dev/null 2>&1 && [[ -n "${DISPLAY:-}" ]]; then
      method="wmctrl"
      local wm_out
      wm_out=$(wmctrl -lp 2>/dev/null || true)
      for p in $(tree_pids "$root_pid"); do
        if grep -qE "^0x[0-9a-f]+[[:space:]]+[-0-9]+[[:space:]]+${p}[[:space:]]" <<<"$wm_out"; then
          echo "${elapsed}:${method}"
          return 0
        fi
      done
    else
      # Wayland / minimal X11 fallback: wait until WebKitGTK / Electron spawns child processes
      local count
      count=$(tree_pids "$root_pid" | wc -w)
      if (( count > 1 )); then
        echo "${elapsed}:${method}"
        return 0
      fi
    fi
    sleep 0.025
  done
}

measure_app() {
  local label="$1"
  shift
  local rss_samples=()
  local ms_samples=()
  local probe_method="unknown"
  for run in $(seq 1 "$RUNS"); do
    local t0 ready_info elapsed rss
    t0=$(date +%s%3N)
    "$@" >/dev/null 2>&1 &
    local pid=$!
    if ! ready_info=$(detect_window_ready "$pid" "$t0"); then
      echo "$label run $run exited early (headless or missing display)"
      return 1
    fi
    elapsed="${ready_info%%:*}"
    probe_method="${ready_info#*:}"
    sleep "$SETTLE_SECS"
    if ! kill -0 "$pid" 2>/dev/null; then
      echo "$label run $run exited during settle window"
      return 1
    fi
    rss=$(tree_rss_mb "$pid")
    ms_samples+=("$elapsed")
    rss_samples+=("$rss")
    kill "$pid" 2>/dev/null || true
    wait "$pid" 2>/dev/null || true
    sleep 0.5
  done
  local ms_summary rss_summary
  ms_summary=$(summarize_series ms "${ms_samples[@]}")
  rss_summary=$(summarize_series MiB "${rss_samples[@]}")
  echo "$label | runs=$RUNS | probe=$probe_method | startup_interactive_ms=$ms_summary | rss_mb=$rss_summary | raw_ms=[${ms_samples[*]}] | raw_rss=[${rss_samples[*]}]"
}

if [[ "${1:-}" == "--check-stats" ]]; then
  echo "ms_summary=$(summarize_series ms 159 122 79 79 79)"
  echo "rss_summary=$(summarize_series MiB 378.11 375.64 374.47 382.31 378.59)"
  exit 0
fi

echo "=== Generating 1,000-note fixture ==="
generate_fixture

if [[ -z "${DISPLAY:-}" && -z "${WAYLAND_DISPLAY:-}" ]]; then
  echo "HEADLESS_ENV: DISPLAY/WAYLAND_DISPLAY not set; desktop GUI launch skipped."
  echo "Run inside an active X11/Wayland session with: MARKMAN_BIN=$MARKMAN_BIN ./scripts/bench-desktop.sh"
  exit 0
fi

if [[ -x "$MARKMAN_BIN" ]]; then
  measure_app "markman.md (no vault)" "$MARKMAN_BIN" || true
  echo "NOTE: markman.md opens vaults via the native folder selector (not CLI args)."
  echo "To measure loaded_ram_1000_notes_mb, open $FIXTURE_DIR in markman.md and sample tree_rss_mb across $RUNS readings."
else
  echo "MARKMAN_BIN_MISSING: $MARKMAN_BIN (build with: cargo build --release -p markman_app --features tauri/custom-protocol)"
fi

if [[ -n "$ELECTRON_BIN" ]]; then
  measure_app "electron_comparator (no vault)" "$ELECTRON_BIN" --new-window --disable-extensions || true
  measure_app "electron_comparator (1000 notes)" "$ELECTRON_BIN" --new-window --disable-extensions "$FIXTURE_DIR" || true
else
  echo "ELECTRON_COMPARATOR: unavailable (neither 'code' nor 'obsidian' found in PATH)"
fi
