#!/usr/bin/env bash
#
# Full-stack e2e runner (see apps/web/tests/README.md).
#
#   ./scripts/e2e.sh                     full suite, 3 shards (3 isolated stacks in parallel)
#   ./scripts/e2e.sh <playwright args>   scoped run, ONE stack, no sharding
#   E2E_SHARDS=<n> ./scripts/e2e.sh ...  n stacks / shards (1 = one stack, no sharding)
#
# Steps:
#   0. build the workspace packages, then the api ONCE into apps/api/dist-e2e and
#      the web app once per shard (production build), the last two in parallel
#   1. per shard: recreate the shard's test database, empty
#   2. per shard: start the worker (it owns the migrator), wait for migrations,
#      then start api + web
#   3. per shard: run Playwright (`--shard=k/n`; its setup project seeds the stack)
#   4. merge the shards' blob reports into apps/web/playwright-report
#   5. fail the run if any api or worker process talked to a host outside
#      loopback that E2E_ALLOWED_HOSTS does not allow
# Logs stream prefixed [s<k>:api] [s<k>:worker] [s<k>:web] [s<k>:pw].
# Tears down on exit, Ctrl-C included, by recorded PID and by port.
#
# Inputs (the only ones), read from the environment, else the root .env, else
# the default; commented examples in env.e2e.example (a scaffolded app receives
# it as .env.e2e.example):
#   E2E_PORT_BASE      shard k uses ports base + 10k ... (default 4800). Every
#                      project on this machine needs its own base.
#   E2E_DB_PREFIX      Neo4j database of shard 1; shard k > 1 appends k
#   E2E_QUEUE_PREFIX   BullMQ prefix of shard 1; shard k > 1 appends k
#   E2E_SHARDS         optional, default 3; a scoped run (any args) uses 1
#                      unless the environment sets E2E_SHARDS
#   E2E_ALLOWED_HOSTS  optional, default api.stripe.com: the hosts the stacks
#                      may reach outside loopback (comma or space separated)
#   PUBLIC_HOSTNAME    the web host; the api host is api.<PUBLIC_HOSTNAME>
# Per-shard E2E_API_PORT / E2E_WEB_PORT / E2E_WORKER_HEALTH_PORT /
# E2E_NEO4J_DATABASE are OUTPUTS handed to Playwright, never read.
#
# Shard layout (k = 1..n; shard 1 is exactly the stack a scoped run starts):
#   ports        api base+10k, web +1, worker health +2 (default base: shard 1
#                4810-4812, shard 2 4820-4822, ...). base + 94 is the e2e dashboard.
#   Neo4j        <E2E_DB_PREFIX>, then <E2E_DB_PREFIX><k>
#   BullMQ       <E2E_QUEUE_PREFIX>, then <E2E_QUEUE_PREFIX><k>
#   web build    apps/web/.next-e2e, then apps/web/.next-e2e-s<k>
#   Playwright   cwd apps/web, then .e2e/s<k> (playwright/.auth is cwd-relative)
#   network log  .e2e/net-<k>.log, allowed addresses in .e2e/allowed-hosts
#   memory log   .e2e/memory.log

set -uo pipefail
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "${ROOT}"

# --------------------------------------------------------------------------
# Inputs
# --------------------------------------------------------------------------
env_value() { [ -f .env ] || return 0; grep "^$1=" .env | tail -1 | cut -d= -f2- | tr -d '"' | tr -d "'" | tr -d '\r'; }
# input <NAME> <default>: the environment's value, else the root .env's, else the default.
input() {
  local value
  value="$(printenv "$1" 2>/dev/null)"
  [ -n "${value}" ] || value="$(env_value "$1")"
  echo "${value:-$2}"
}

# Defaults are assigned to their own variables first: a literal "{{name}}" holds
# a brace pair, and nesting one inside a ${VAR:-default} expansion is asking a
# shell parser for trouble. Two lines, no ambiguity.
DEFAULT_PORT_BASE=4800
DEFAULT_DB_PREFIX="{{name}}test"
DEFAULT_QUEUE_PREFIX="{{name}}e2e"
DEFAULT_PUBLIC_HOSTNAME="{{name}}.test"
DEFAULT_ALLOWED_HOSTS="api.stripe.com"

PORT_BASE="$(input E2E_PORT_BASE "${DEFAULT_PORT_BASE}")"
DB_PREFIX="$(input E2E_DB_PREFIX "${DEFAULT_DB_PREFIX}")"
QUEUE_PREFIX="$(input E2E_QUEUE_PREFIX "${DEFAULT_QUEUE_PREFIX}")"
ALLOWED_HOSTS="$(input E2E_ALLOWED_HOSTS "${DEFAULT_ALLOWED_HOSTS}")"

case "${PORT_BASE}" in
  ''|*[!0-9]*) echo "[e2e] E2E_PORT_BASE must be a positive integer, got '${PORT_BASE}'"; exit 2 ;;
esac

# The recreate step DROPS the shard databases. A prefix equal to the dev
# database would drop the dev data, so it is refused outright.
DEV_DB="$(env_value NEO4J_DATABASE)"
if [ -n "${DEV_DB}" ] && [ "${DB_PREFIX}" = "${DEV_DB}" ]; then
  echo "[e2e] E2E_DB_PREFIX (${DB_PREFIX}) equals the dev NEO4J_DATABASE; the run would drop it. Pick another prefix."
  exit 2
fi

# --------------------------------------------------------------------------
# Shard count
# --------------------------------------------------------------------------
if [ -n "${E2E_SHARDS:-}" ]; then
  SHARDS="${E2E_SHARDS}"
elif [ "$#" -gt 0 ]; then
  SHARDS=1
else
  SHARDS="$(input E2E_SHARDS 3)"
fi
case "${SHARDS}" in
  ''|*[!0-9]*) echo "[e2e] E2E_SHARDS must be a positive integer, got '${SHARDS}'"; exit 2 ;;
esac
[ "${SHARDS}" -ge 1 ] || { echo "[e2e] E2E_SHARDS must be >= 1"; exit 2; }

RUN_STARTED=$(date +%s)
E2E_DIR="${ROOT}/.e2e"
WEB_DIR="${ROOT}/apps/web"
PW_BIN="${WEB_DIR}/node_modules/.bin/playwright"
PW_CONFIG="${WEB_DIR}/playwright.config.ts"
HELPER="apps/web/tests/scripts/e2e-db.mjs"

# Hosts come from PUBLIC_HOSTNAME (root .env), so a project that renames its
# dev host does not have to edit this script. Both names must resolve to
# 127.0.0.1 in /etc/hosts.
WEB_HOST="$(input PUBLIC_HOSTNAME "${DEFAULT_PUBLIC_HOSTNAME}")"
API_HOST="api.${WEB_HOST}"

# The worker runs from this directory: the migrator reads `<cwd>/dist/neo4j.migrations`,
# so `dist` here points at the e2e build. The other entries are every directory the
# api reads relative to process.cwd() (`grep -rn 'process.cwd()' apps/api/src
# packages/nestjs-neo4jsonapi/src`): the e-mail templates in the template. A project
# that reads more adds them to WORKER_CWD_ENTRIES. It sits two levels below the repo
# root like apps/api, so `<cwd>/../../.env`-style paths still resolve.
WORKER_CWD="${E2E_DIR}/api-cwd"
WORKER_CWD_ENTRIES=(templates)

# --------------------------------------------------------------------------
# External services
# --------------------------------------------------------------------------
# Every external-service key of env.example, and what the e2e stack does with it.
# Each one is either overridden in FAKE_ENV (set on the worker and api command
# lines, which beats their `dotenv` load: already-set env wins, an EMPTY value
# too) or kept, with why. The network check at the end of the run proves the
# result: any connection outside loopback to a host E2E_ALLOWED_HOSTS does not
# list fails the run. A project adds its own keys here when it adds a service.
#   kept — Stripe test mode, allowed by E2E_ALLOWED_HOSTS so subscription guards
#     are exercised for real: STRIPE_SECRET_KEY, STRIPE_WEBHOOK_SECRET,
#     STRIPE_API_VERSION, NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY
#   kept — loopback in the template's env.example (local Loki / Tempo, Neo4j,
#     Redis): LOKI_*, TEMPO_*, NEO4J_*, REDIS_*
#   kept — no template e2e flow reaches them; a call would show in the network
#     check: AI_*, VISION_*, EMBEDDER_*, TRANSCRIBER_* (no spec calls a model),
#     EMAIL_PROVIDER / EMAIL_API_KEY / EMAIL_FROM (no spec sends mail),
#     DISCORD_CLIENT_SECRET / NEXT_PUBLIC_DISCORD_CLIENT_ID and
#     GOOGLE_CLIENT_SECRET / NEXT_PUBLIC_GOOGLE_CLIENT_ID (OAuth redirects only,
#     never followed), TURNSTILE_SECRET_KEY / NEXT_PUBLIC_TURNSTILE_SITE_KEY
#     (no page renders a widget), NEXT_PUBLIC_GOOGLE_MAPS_API_KEY (browser-side
#     only, not one of the processes the check samples)
# A project whose suite reaches one of those points it at a local fake here (a
# fake AI upstream on base + 5, a mail sink on base + 6 / + 7), never at the
# real service: e.g. DISCORD_TOKEN="" so no shard logs a real bot in.
FAKE_ENV=()

# --------------------------------------------------------------------------
# Shard layout: `layout <k>` sets every per-shard variable for shard k
# --------------------------------------------------------------------------
layout() {
  local k="$1" base=$((PORT_BASE + 10 * $1))
  SHARD="${k}"
  API_PORT=${base}
  WEB_PORT=$((base + 1))
  # Reserved and freed on teardown. It is only listened on when the app opts in
  # with bootstrap({ worker: { healthCheckPort: ... } }); the template does not,
  # and the migration check is the worker's real readiness signal.
  WORKER_HEALTH_PORT=$((base + 2))
  # BullMQ key prefixes MUST differ from the dev stack's (root .env:
  # REDIS_QUEUE) AND from every other shard's. Redis is a single shared
  # instance, also used by other projects on this machine. Without distinct
  # prefixes, two stacks' workers consume the SAME queues: a job enqueued by one
  # stack is executed by the other, against the OTHER stack's database. The
  # failure is intermittent and looks like a bug in the code under test: an
  # endpoint that only ENQUEUES returns 2xx immediately while the wrong worker
  # applies the effect to the wrong database. The prefix also namespaces every
  # other Redis key the stack writes, so shards share nothing in Redis.
  if [ "${k}" = "1" ]; then
    TEST_DB="${DB_PREFIX}"
    SHARD_QUEUE="${QUEUE_PREFIX}"
    WEB_DIST_DIR=".next-e2e"
    PW_CWD="${WEB_DIR}"
  else
    TEST_DB="${DB_PREFIX}${k}"
    SHARD_QUEUE="${QUEUE_PREFIX}${k}"
    WEB_DIST_DIR=".next-e2e-s${k}"
    PW_CWD="${E2E_DIR}/s${k}"
  fi
  SHARD_DIR="${E2E_DIR}/s${k}"
  API_URL_E2E="http://${API_HOST}:${API_PORT}/"
  WEB_URL_E2E="http://${WEB_HOST}:${WEB_PORT}"

  # What the shard's own processes need to find each other. Set on the command
  # line of every process, which beats their `dotenv` load of the root .env.
  # JWT_EXPIRES_IN is set to 1h per shard so a run longer than the 15m default keeps its token.
  SHARD_ENV=(
    NEO4J_DATABASE="${TEST_DB}"
    REDIS_QUEUE="${SHARD_QUEUE}"
    API_URL="${API_URL_E2E}"
    APP_URL="${WEB_URL_E2E}/"
    JWT_EXPIRES_IN="1h"
  )

  # What the shard's Playwright process reads (tests/e2e.env.ts).
  PW_ENV=(
    E2E_API_PORT="${API_PORT}"
    E2E_WEB_PORT="${WEB_PORT}"
    E2E_WORKER_HEALTH_PORT="${WORKER_HEALTH_PORT}"
    E2E_PUBLIC_HOSTNAME="${WEB_HOST}"
    E2E_NEO4J_DATABASE="${TEST_DB}"
  )

  # The web app runs a PRODUCTION build (next build -> next start), NOT `next dev`.
  # Under dev every route cold-compiles on first hit (15-110s each), so the suite
  # takes 45+ minutes and flakes on compile timeouts. A production build compiles
  # once, then serves in <1s, and instrumentation bootstraps before render, so the
  # dev-only SSR registry race cannot occur.
  #  - E2E_BUILD=true -> next.config.js uses distDir ".next-e2e" (E2E_DIST_DIR names
  #    the other shards' directories), so these builds never touch the dev server's
  #    `.next`. Sharing it makes a running `next dev` 404 every route. Set for the
  #    BUILD and for `start`.
  #  - NEXT_PUBLIC_* are inlined at BUILD time, so every shard needs its own build:
  #    its api URL carries its own port. The web scripts' `dotenv -e ../../.env`
  #    does not override env that is already set, so these values win over the
  #    root .env dev values.
  #  - E2E_INSECURE_COOKIES=true is exported for apps whose auth cookies read it.
  #    The suite itself plants the session cookies through Playwright
  #    (tests/support/auth.ts) and does not depend on it.
  WEB_ENV=(
    E2E_BUILD="true"
    E2E_DIST_DIR="${WEB_DIST_DIR}"
    E2E_INSECURE_COOKIES="true"
    PORT="${WEB_PORT}"
    APP_URL="${WEB_URL_E2E}/"
    API_URL="${API_URL_E2E}"
    API_INTERNAL_URL="${API_URL_E2E}"
    NEXT_PUBLIC_API_URL="${API_URL_E2E}"
    NEXT_PUBLIC_ADDRESS="${WEB_URL_E2E}"
  )
}

shard_ports() { layout "$1"; echo "${API_PORT} ${WEB_PORT} ${WORKER_HEALTH_PORT}"; }
ALL_PORTS=""
for k in $(seq 1 "${SHARDS}"); do ALL_PORTS="${ALL_PORTS} $(shard_ports "${k}")"; done

# --------------------------------------------------------------------------
# Process helpers
# --------------------------------------------------------------------------
# Prefixes every line with the source tag. BSD sed -l flushes per line, so the
# dashboard (which reads this script's stdout through a pipe) sees lines live.
tag() { sed -l "s/^/[$1] /"; }
note() { echo "[s${SHARD}:e2e] $*"; }

# NEVER kill a process by matching its NAME or command line. Several projects
# run on this machine at once and their command lines are identical, so a
# name-pattern kill destroys unrelated work. Everything below kills a PID this
# script captured, or a PID that is LISTENING on one of this run's ports and
# belongs to this checkout.
killtree() { local pid="$1"; for c in $(pgrep -P "${pid}" 2>/dev/null); do killtree "${c}"; done; kill -9 "${pid}" 2>/dev/null || true; }

# True when the process belongs to this checkout: its command line names a path
# in ${ROOT}, or its working directory is inside it. A git worktree under
# ${ROOT}/.claude/worktrees/ is another checkout, not this one: a process whose
# cwd is there is never ours, and a command-line path there does not count.
# "${ROOT}-other/..." (a sibling whose name starts with ours) does not count either.
ours() {
  local pid="$1" args cwd wt="${ROOT}/.claude/worktrees/"
  cwd="$(lsof -a -p "${pid}" -d cwd -Fn 2>/dev/null | sed -n 's/^n//p' | head -1)"
  case "${cwd}" in "${wt}"*) return 1 ;; esac
  args="$(ps -o args= -p "${pid}" 2>/dev/null)"
  args="${args//"${wt}"/}"
  case "${args} " in *"${ROOT}/"*|*"${ROOT} "*) return 0 ;; esac
  case "${cwd}" in "${ROOT}"|"${ROOT}"/*) return 0 ;; esac
  return 1
}

# Frees the given ports of LEFTOVER e2e processes (an earlier run killed with
# SIGKILL). Only LISTENERS (-sTCP:LISTEN): a bare `lsof -ti tcp:PORT` also matches
# ESTABLISHED client sockets (a browser tab, the Playwright runner, a shell),
# which are not ours to kill. A listener that does not belong to this checkout is
# never killed: the run stops and names it instead.
free_ports() {
  local p pid ppid foreign=0
  for p in "$@"; do
    for pid in $(lsof -tiTCP:"${p}" -sTCP:LISTEN 2>/dev/null); do
      if ours "${pid}"; then
        ppid="$(ps -o ppid= -p "${pid}" 2>/dev/null | tr -d ' ')"
        kill -9 "${pid}" 2>/dev/null || true
        if [ -n "${ppid}" ] && [ "${ppid}" != "1" ] && ours "${ppid}"; then kill -9 "${ppid}" 2>/dev/null || true; fi
      else
        echo "[e2e] port ${p} is held by pid ${pid} ($(ps -o args= -p "${pid}" 2>/dev/null | cut -c1-120)), which is not part of this checkout"
        foreign=1
      fi
    done
  done
  return "${foreign}"
}

PIDS=()          # every long-running process this run started
BUILD_PIDS=()    # the parallel builds, until they have exited
PW_PIDS=()       # Playwright, per shard (index = shard), until it has exited
SAMPLER_PID=""
NET_SAMPLER_PID=""
STACK_PIDS_FILE="${E2E_DIR}/stack-pids"   # "<shard> <component> <pid>" lines, read by the memory and network samplers
ALLOWED_HOSTS_FILE="${E2E_DIR}/allowed-hosts"   # "<host> <address>" lines, resolved once at start
NET_CHECK="${ROOT}/scripts/e2e-net-check.mjs"

cleanup() {
  echo ""; echo "==> [e2e] tearing down stack"
  # bash reports every job it reaps ("Killed: 9 ..."); none of it is news here.
  exec 2>/dev/null
  [ -n "${SAMPLER_PID}" ] && kill "${SAMPLER_PID}" 2>/dev/null
  [ -n "${NET_SAMPLER_PID}" ] && kill "${NET_SAMPLER_PID}" 2>/dev/null
  for pid in ${BUILD_PIDS[@]+"${BUILD_PIDS[@]}"} ${PW_PIDS[@]+"${PW_PIDS[@]}"}; do [ -n "${pid:-}" ] && killtree "${pid}"; done
  for pid in ${PIDS[@]+"${PIDS[@]}"}; do [ -n "${pid:-}" ] && killtree "${pid}"; done
  # shellcheck disable=SC2086
  free_ports ${ALL_PORTS} >/dev/null
}
trap cleanup EXIT
trap 'exit 130' INT
trap 'exit 143' TERM

# --------------------------------------------------------------------------
# 0. Ports, run directory, builds
# --------------------------------------------------------------------------
if [ "${SHARDS}" -gt 1 ]; then
  echo "[e2e] ${SHARDS} shards: ${SHARDS} isolated stacks, Playwright --shard=k/${SHARDS} on each"
fi
echo "==> [e2e] freeing test ports"
# shellcheck disable=SC2086
free_ports ${ALL_PORTS} || { echo "[e2e] free those ports (or lower E2E_SHARDS) and run again"; exit 1; }

rm -rf "${E2E_DIR}"
mkdir -p "${WORKER_CWD}"
ln -s ../../apps/api/dist-e2e "${WORKER_CWD}/dist"
for entry in "${WORKER_CWD_ENTRIES[@]}"; do ln -s "../../apps/api/${entry}" "${WORKER_CWD}/${entry}"; done
: > "${STACK_PIDS_FILE}"
for k in $(seq 1 "${SHARDS}"); do
  layout "${k}"
  mkdir -p "${SHARD_DIR}" "${PW_CWD}/playwright/.auth"
done

# The hosts the stacks may reach outside loopback, resolved ONCE, before any
# stack process starts. The network check at the end compares against exactly
# these addresses, recorded here so a failed check can be read back.
# shellcheck disable=SC2086
node "${NET_CHECK}" resolve ${ALLOWED_HOSTS//,/ } > "${ALLOWED_HOSTS_FILE}" \
  || { echo "[e2e] resolving E2E_ALLOWED_HOSTS (${ALLOWED_HOSTS}) failed"; exit 1; }
echo "[e2e] allowed hosts outside loopback: $(awk '{ printf "%s%s=%s", (NR > 1 ? ", " : ""), $1, $2 }' "${ALLOWED_HOSTS_FILE}")"

# --------------------------------------------------------------------------
# Network sampler: every established TCP connection of each shard's api and
# worker process trees, every 2s, into .e2e/net-<k>.log ("<epoch> <lsof
# line>"). Started with the first worker, so boot-time connections (a bot
# login, a provider handshake) are recorded too.
# --------------------------------------------------------------------------
tree_pids() {
  local pid="$1" c
  echo "${pid}"
  for c in $(pgrep -P "${pid}" 2>/dev/null); do tree_pids "${c}"; done
}
sample_network() {
  local k shard component pid pids now
  while true; do
    now="$(date +%s)"
    for k in $(seq 1 "${SHARDS}"); do
      pids=""
      while read -r shard component pid; do
        [ "${shard}" = "${k}" ] || continue
        case "${component}" in api|worker) pids="${pids} $(tree_pids "${pid}")" ;; esac
      done < "${STACK_PIDS_FILE}"
      pids="$(echo ${pids} | tr ' ' ',')"
      [ -n "${pids}" ] || continue
      lsof -nP -iTCP -sTCP:ESTABLISHED -a -p "${pids}" 2>/dev/null | sed "s/^/${now} /" >> "${E2E_DIR}/net-${k}.log"
    done
    sleep 2
  done
}
# Prints every remote address outside loopback that is not an allowed one;
# returns 1 when there is any.
check_network() {
  local k logs=()
  [ -n "${NET_SAMPLER_PID}" ] && kill "${NET_SAMPLER_PID}" 2>/dev/null
  NET_SAMPLER_PID=""
  for k in $(seq 1 "${SHARDS}"); do logs+=("${E2E_DIR}/net-${k}.log"); done
  echo "[e2e] network check (api, worker): remote addresses outside loopback and ${ALLOWED_HOSTS}"
  if node "${NET_CHECK}" check "${ALLOWED_HOSTS_FILE}" "${logs[@]}"; then
    echo "    none: no stack reached a foreign address"
    return 0
  fi
  echo "[e2e] FAILED: the stack reached the foreign addresses above (logs: .e2e/net-<k>.log)"
  return 1
}

# The api and the web build import the workspace packages, so their dist output
# must exist before either compiles. `<app>^...` is turbo's "everything <app>
# depends on, but not <app> itself", so this adapts to whatever packages the
# project actually has instead of naming them here and rotting. Turbo caches it,
# so it is a no-op after the first run. The two apps are deliberately NOT built
# here: the e2e builds below write their own directories and need the e2e env
# exported into them, which turbo's strict env mode would filter out.
echo "==> [e2e] building workspace packages"
pnpm turbo run build \
  --filter={{name}}-api^... \
  --filter={{name}}-web^... > >(tag "packages") 2>&1 \
  || { echo "[e2e] workspace package build failed"; exit 1; }

echo "==> [e2e] recreating test databases (${SHARDS})"
for k in $(seq 1 "${SHARDS}"); do
  layout "${k}"
  env E2E_NEO4J_DATABASE="${TEST_DB}" node "${HELPER}" recreate 2>&1 | tag "s${k}:db" \
    || { echo "[e2e] recreate failed (shard ${k}: ${TEST_DB})"; exit 1; }
done

# Everything the stacks run is built here, once, in parallel: the api (which
# also runs as the worker) into dist-e2e/, and one web build per shard. Nothing
# below runs a watcher, so no e2e process writes apps/api/dist, dist-worker or
# apps/web/.next, which the dev stack owns. The api build finishes first; the
# workers, migrations and api start while the web builds are still running.
echo "[e2e] compiling API (dist-e2e) and WEB ×${SHARDS} (production) in the background"
BUILD_STARTED=$(date +%s)
BUILD_NAMES=()
( exec pnpm --filter {{name}}-api exec nest build -p tsconfig.e2e.json ) > >(tag "api-build") 2>&1 &
BUILD_NAMES+=("api"); BUILD_PIDS+=("$!")
for k in $(seq 1 "${SHARDS}"); do
  layout "${k}"
  ( exec env "${WEB_ENV[@]}" pnpm --filter {{name}}-web build ) > >(tag "s${k}:web-build") 2>&1 &
  BUILD_NAMES+=("web s${k}"); BUILD_PIDS+=("$!")
done

# Waits for the builds at indexes $@ of BUILD_PIDS; exits when one failed.
wait_builds() {
  local i failed=0
  for i in "$@"; do
    if ! wait "${BUILD_PIDS[$i]}"; then
      echo "[e2e] ${BUILD_NAMES[$i]} build failed"
      failed=1
    fi
    BUILD_PIDS[$i]=""
  done
  return "${failed}"
}
# Index 0 is the api.
wait_builds 0 || { echo "[e2e] api build failed, see above"; exit 1; }
echo "[e2e] API compiled in $(( $(date +%s) - BUILD_STARTED ))s"
[ -f "${ROOT}/apps/api/dist-e2e/main.js" ] || { echo "[e2e] apps/api/dist-e2e/main.js missing after the build"; exit 1; }

# --------------------------------------------------------------------------
# 1-2. Per-shard stacks
# --------------------------------------------------------------------------
# Every node process runs the dist-e2e build with plain `node`, with the heap
# the production scripts set (apps/api/package.json `start:prod`).
# e2e-offline-tiktoken.cjs answers LangChain's hard-coded tiktoken.pages.dev
# download from the local js-tiktoken tables (see the file), so no stack
# reaches that CDN.
NODE_FLAGS=(--max-old-space-size=6144 --require "${ROOT}/scripts/e2e-offline-tiktoken.cjs")

# BOOT ORDER MATTERS. The WORKER owns the migrator (a worker-only provider) AND,
# like the API, its repositories create fulltext indexes/constraints in
# onModuleInit via a check-then-create (TOCTOU) pattern. If API and WORKER
# bootstrap concurrently against a freshly-recreated database, both see no index
# and both CREATE it -> "An equivalent index already exists" crashes one
# process, intermittently. So: start the WORKER ALONE, wait for migrations, THEN
# start API and WEB, whose onModuleInit checks then find the existing schema and
# create nothing. Shards are independent databases, so their workers boot side
# by side.
echo "==> [e2e] starting WORKER ×${SHARDS} — migrator + schema owner (dist-e2e, cwd .e2e/api-cwd)"
for k in $(seq 1 "${SHARDS}"); do
  layout "${k}"
  note "worker db=${TEST_DB} queue=${SHARD_QUEUE} health :${WORKER_HEALTH_PORT}"
  ( cd "${WORKER_CWD}" && exec env API_WORKER_HEALTH_PORT="${WORKER_HEALTH_PORT}" \
      "${SHARD_ENV[@]}" ${FAKE_ENV[@]+"${FAKE_ENV[@]}"} \
      node "${NODE_FLAGS[@]}" "${ROOT}/apps/api/dist-e2e/main.js" --mode=worker ) > >(tag "s${k}:worker") 2>&1 &
  PIDS+=("$!"); disown "$!"; echo "${k} worker $!" >> "${STACK_PIDS_FILE}"
done
( sample_network ) & NET_SAMPLER_PID=$!; disown "${NET_SAMPLER_PID}"

echo "==> [e2e] waiting for migrations in every shard's test database (the workers apply them)"
for k in $(seq 1 "${SHARDS}"); do
  layout "${k}"
  migrated=0
  for _ in $(seq 1 90); do
    if env E2E_NEO4J_DATABASE="${TEST_DB}" node "${HELPER}" check >/dev/null 2>&1; then migrated=1; break; fi
    sleep 2
  done
  [ "${migrated}" = "1" ] || { echo "[e2e] FAILED: migrations not applied in ${TEST_DB} (see [s${k}:worker] logs)"; exit 1; }
done
echo "==> [e2e] migrations applied — starting API + WEB"

# CORS_ORIGINS carries localhost as well as the custom host: the chromium-pwa
# project loads the SAME web server via http://localhost:<web port>, because
# navigator.serviceWorker only exists in a secure context and a custom /etc/hosts
# name over plain HTTP is not one (localhost is, by definition). Client-side API
# calls from that origin need to be allowed or every fetch on the page fails.
#
# RATE_LIMIT_ENABLED=false: the login route hard-codes a per-IP @Throttle that
# the env-configured global throttlers cannot raise, and a suite that logs in
# repeatedly from 127.0.0.1 otherwise starts collecting 429s. No spec asserts
# throttling, and production defaults are untouched: it is set here only.
echo "==> [e2e] starting API ×${SHARDS} (dist-e2e)"
for k in $(seq 1 "${SHARDS}"); do
  layout "${k}"
  note "api db=${TEST_DB} on :${API_PORT}"
  ( cd "${ROOT}/apps/api" && exec env API_PORT="${API_PORT}" PORT="${API_PORT}" \
      "${SHARD_ENV[@]}" \
      CORS_ORIGINS="${WEB_URL_E2E},http://localhost:${WEB_PORT}" \
      RATE_LIMIT_ENABLED="false" \
      ${FAKE_ENV[@]+"${FAKE_ENV[@]}"} \
      node "${NODE_FLAGS[@]}" "${ROOT}/apps/api/dist-e2e/main.js" --mode=api ) > >(grep --line-buffered -vE "Mapped \{" | tag "s${k}:api") 2>&1 &
  PIDS+=("$!"); disown "$!"; echo "${k} api $!" >> "${STACK_PIDS_FILE}"
done

# The web builds have been running since step 0.
echo "==> [e2e] building WEB ×${SHARDS} (production), waiting for the builds started earlier"
# shellcheck disable=SC2046
if ! wait_builds $(seq 1 "${SHARDS}"); then
  # The dashboard reads this exact wording as a failed web build.
  echo "[e2e] web build failed"
  exit 1
fi
echo "[e2e] builds done in $(( $(date +%s) - BUILD_STARTED ))s"

echo "==> [e2e] starting WEB ×${SHARDS} (next start)"
for k in $(seq 1 "${SHARDS}"); do
  layout "${k}"
  note "web (${WEB_DIST_DIR}) on :${WEB_PORT}"
  ( exec env "${WEB_ENV[@]}" pnpm --filter {{name}}-web start ) \
    > >(grep --line-buffered -vE "injecting env|injected env" | tag "s${k}:web") 2>&1 &
  PIDS+=("$!"); disown "$!"; echo "${k} web $!" >> "${STACK_PIDS_FILE}"
done

for k in $(seq 1 "${SHARDS}"); do
  layout "${k}"
  for url in "${API_URL_E2E}" "${WEB_URL_E2E}/"; do
    echo "==> [e2e] waiting for ${url}"
    curl -s -o /dev/null --retry 120 --retry-delay 2 --retry-connrefused --max-time 260 "${url}" \
      || { echo "[e2e] ${url} never came up"; exit 1; }
  done
done
BOOT_SECONDS=$(( $(date +%s) - RUN_STARTED ))

# --------------------------------------------------------------------------
# Memory sampler: peak RSS per shard and component (process tree included,
# so "pw" counts the Playwright runner, its worker and the Chromium it drives)
# --------------------------------------------------------------------------
tree_rss_kb() {
  local pid="$1" total c
  total="$(ps -o rss= -p "${pid}" 2>/dev/null | tr -d ' ')"
  total="${total:-0}"
  for c in $(pgrep -P "${pid}" 2>/dev/null); do total=$(( total + $(tree_rss_kb "${c}") )); done
  echo "${total}"
}
sample_memory() {
  while true; do
    while read -r shard component pid; do
      echo "${shard} ${component} $(tree_rss_kb "${pid}")"
    done < "${STACK_PIDS_FILE}" >> "${E2E_DIR}/memory.log"
    sleep 20
  done
}
print_memory() {
  [ -s "${E2E_DIR}/memory.log" ] || return 0
  echo "[e2e] peak RSS per shard (MB, sampled every 20s; each component's process tree)"
  awk '{ key=$1" "$2; if ($3 > peak[key]) peak[key]=$3 }
       END { for (key in peak) { split(key, a, " "); printf "%s %s %d\n", a[1], a[2], peak[key]/1024 } }' \
    "${E2E_DIR}/memory.log" | sort -k1,1n -k2,2 | awk '
      { line[$1] = line[$1] sprintf(" %s=%d", $2, $3); sum[$1] += $3 }
      END { for (s in line) printf "    shard %s:%s (sum of peaks %d MB)\n", s, line[s], sum[s] }' | sort
}

# --------------------------------------------------------------------------
# 3. Playwright
# --------------------------------------------------------------------------
# Any args to this script are forwarded to `playwright test`, so you can scope
# the run instead of executing the whole suite:
#   ./scripts/e2e.sh                                  # everything, sharded
#   ./scripts/e2e.sh --project=chromium-smoke         # one project, one stack
#   ./scripts/e2e.sh tests/smoke/app.smoke.spec.ts    # one spec
#   ./scripts/e2e.sh --grep administration            # by title
# The `setup` project (seed + login) runs automatically as a dependency, in
# every shard, so every stack is seeded.
if [ "${SHARDS}" -eq 1 ]; then
  layout 1
  if [ "$#" -gt 0 ]; then
    echo "==> [e2e] stack is up (boot ${BOOT_SECONDS}s). running Playwright (scoped): $*"
  else
    echo "==> [e2e] stack is up (boot ${BOOT_SECONDS}s). running Playwright (full suite, one stack)"
  fi
  ( sample_memory ) & SAMPLER_PID=$!
  (cd "${WEB_DIR}" && env "${PW_ENV[@]}" "${PW_BIN}" test -c "${PW_CONFIG}" "$@") 2>&1 | tag "s1:pw"
  code=$?
  echo "[e2e] Playwright finished in $(( $(date +%s) - RUN_STARTED - BOOT_SECONDS ))s; total wall time $(( $(date +%s) - RUN_STARTED ))s"
  print_memory
  echo "==> [e2e] Playwright exited with code ${code}"
  # A foreign connection fails the run even when every test passed.
  check_network || { [ "${code}" = "0" ] && code=1; }
  exit "${code}"
fi

echo "==> [e2e] stack is up (boot ${BOOT_SECONDS}s). running Playwright: ${SHARDS} shards in parallel${*:+, args: $*}"
PW_STARTED=$(date +%s)
for k in $(seq 1 "${SHARDS}"); do
  layout "${k}"
  mkdir -p "${SHARD_DIR}/blob"
  (
    started=$(date +%s)
    cd "${PW_CWD}" && env "${PW_ENV[@]}" E2E_BLOB_DIR="${SHARD_DIR}/blob" \
      "${PW_BIN}" test -c "${PW_CONFIG}" --shard="${k}/${SHARDS}" --output="${SHARD_DIR}/test-results" "$@"
    code=$?
    echo "${code} $(( $(date +%s) - started ))" > "${SHARD_DIR}/result"
    exit "${code}"
  ) > >(tag "s${k}:pw") 2>&1 &
  PW_PIDS[${k}]=$!
  echo "${k} pw ${PW_PIDS[${k}]}" >> "${STACK_PIDS_FILE}"
done
( sample_memory ) & SAMPLER_PID=$!

overall=0
for k in $(seq 1 "${SHARDS}"); do
  wait "${PW_PIDS[${k}]}" || overall=1
done
PW_PIDS=()
sleep 1   # let the tagged log pipes drain before the summary

echo "[e2e] per-shard results"
for k in $(seq 1 "${SHARDS}"); do
  layout "${k}"
  if [ -f "${SHARD_DIR}/result" ]; then
    read -r code seconds < "${SHARD_DIR}/result"
    echo "    shard ${k}: exit ${code}, ${seconds}s"
    [ "${code}" = "0" ] || overall=1
  else
    echo "    shard ${k}: no result (killed?)"
    overall=1
  fi
done
echo "    Playwright phase $(( $(date +%s) - PW_STARTED ))s, boot ${BOOT_SECONDS}s, total wall time $(( $(date +%s) - RUN_STARTED ))s"
print_memory

# --------------------------------------------------------------------------
# 4. One HTML report out of the shards' blob reports
# --------------------------------------------------------------------------
mkdir -p "${E2E_DIR}/blob"
for k in $(seq 1 "${SHARDS}"); do cp "${E2E_DIR}/s${k}/blob/"*.zip "${E2E_DIR}/blob/" 2>/dev/null; done
echo "[e2e] merging the shards' reports into apps/web/playwright-report"
rm -rf "${WEB_DIR}/playwright-report"
(cd "${WEB_DIR}" && PLAYWRIGHT_HTML_OPEN=never "${PW_BIN}" merge-reports -c "${PW_CONFIG}" --reporter html "${E2E_DIR}/blob") 2>&1 | tag "report"
echo "    open it with: pnpm --filter {{name}}-web exec playwright show-report"

echo "==> [e2e] Playwright exited with code ${overall}"

# --------------------------------------------------------------------------
# 5. Network check: a foreign connection fails the run even when every test passed
# --------------------------------------------------------------------------
check_network || overall=1
exit "${overall}"
