#!/usr/bin/env bash
#
# Runs install, lint, build, the RBAC path check, test and the full e2e suite in order, stopping at
# the first failure. Prints one line per step and a final SUCCESS / FAILURE.
# Each step's full output goes to logs/check/<step>.log (not under .e2e/, which
# scripts/e2e.sh wipes at start).
#
#   ./scripts/check.sh

set -uo pipefail
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "${ROOT}"

LOG_DIR="${ROOT}/logs/check"
rm -rf "${LOG_DIR}"
mkdir -p "${LOG_DIR}"

# step <name> <command...>: runs the command, logs its output, exits on failure.
step() {
  local name="$1"; shift
  local log="${LOG_DIR}/${name}.log"
  local start=${SECONDS}
  printf '%-8s ... ' "${name}"
  if "$@" >"${log}" 2>&1; then
    echo "ok ($((SECONDS - start))s)"
  else
    echo "FAILED ($((SECONDS - start))s)"
    [ "${name}" = "e2e" ] && load_warning "after the failed e2e run"
    echo
    tail -40 "${log}"
    echo
    echo "FAILURE at ${name}, full log: ${log}"
    exit 1
  fi
}

# The e2e run boots three full stacks and its tests wait a few seconds for each
# save. On a machine already busy with other work (another checkout's test
# suite, say) saves slow down and unrelated tests fail. load_warning prints a
# warning when the 1-minute load average is above twice the core count, so a
# red run caused by load says so. It never fails the check.
load_warning() {
  local cores load
  cores="$(sysctl -n hw.ncpu 2>/dev/null || nproc 2>/dev/null || echo 0)"
  load="$(sysctl -n vm.loadavg 2>/dev/null | awk '{print $2}')"
  [ -n "${load}" ] || load="$(awk '{print $1}' /proc/loadavg 2>/dev/null)"
  [ -n "${load}" ] && [ "${cores}" -gt 0 ] || return 0
  if awk -v l="${load}" -v c="${cores}" 'BEGIN { exit !(l > 2 * c) }'; then
    echo "WARNING ${1}: load average ${load} on ${cores} cores. e2e failures can come from the load"
    echo "        rather than the code; check 'uptime' and run again when the machine is quieter."
  fi
}

# pnpm build shares apps/web/.next with next dev, so a build under a running
# dev server leaves it 404ing every route. Refuse to start instead. The ports
# are the API_PORT and PORT the dev servers read from the root .env.
env_port() { grep -E "^$1=" "${ROOT}/.env" 2>/dev/null | tail -1 | cut -d= -f2 | tr -d '"'"'"' '; }
for port in "$(env_port API_PORT)" "$(env_port PORT)"; do
  [ -n "${port}" ] || continue
  pids="$(lsof -tiTCP:"${port}" -sTCP:LISTEN 2>/dev/null)"
  if [ -n "${pids}" ]; then
    echo "FAILURE: port ${port} is in use (pid ${pids//$'\n'/ }). Stop the dev server first: pnpm build would break it."
    exit 1
  fi
done

step install pnpm install
step lint    pnpm lint
step build   pnpm build
step rbac    pnpm --filter {{name}}-api generate:rbac-paths:check
step test    pnpm test
load_warning "before e2e"
step e2e     bash scripts/e2e.sh

echo
echo "SUCCESS"
