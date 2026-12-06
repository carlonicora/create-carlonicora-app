# End-to-end tests

This suite drives the **real application** — Next.js UI → NestJS api → Neo4j —
to verify behaviour end to end. It is **deterministic**: every run starts from a
freshly recreated, freshly migrated, freshly seeded database, so a test either
passes for a real reason or fails for a real reason, never because of leftover
state.

The template ships the harness plus **two exemplar specs**. Everything else is
yours to add. Read this file before writing the third one.

---

## 1. Running it

```bash
pnpm test:e2e
```

That runs `scripts/e2e.sh`, which is the whole runtime. A full run starts
**three isolated stacks** (shards) side by side and splits the spec files
between them with Playwright's `--shard=k/3`. It:

1. Reads its inputs from the environment, else the root `.env`, else the
   defaults (see `.env.e2e.example`), and frees this checkout's e2e ports. A
   port held by any other process (another project, a git worktree under
   `.claude/worktrees/`) is never killed: the run stops and names it.
2. Builds the workspace packages (turbo-cached, a no-op after the first run).
3. Recreates each shard's test database, empty: `{{name}}test`, then
   `{{name}}test2`, `{{name}}test3`.
4. Builds the api **once** into `apps/api/dist-e2e` and the web app **once per
   shard** (production builds, in parallel).
5. Boots each shard's **worker alone** and waits until every migration file on
   disk has been applied.
6. Boots each shard's **api** and **production web server**, then waits for
   them to answer.
7. Runs Playwright, one process per shard, and merges the shards' reports into
   `apps/web/playwright-report`.
8. Checks the network log: if any api or worker process reached an address
   outside loopback that `E2E_ALLOWED_HOSTS` (default `api.stripe.com`) does
   not resolve to, the run fails even when every test passed.
9. Tears every stack down on exit — including on Ctrl+C.

Any argument is forwarded verbatim to `playwright test` and starts **one** stack
instead of three, so a run can be scoped:

```bash
pnpm test:e2e --project=chromium-smoke
pnpm test:e2e tests/smoke/app.smoke.spec.ts
pnpm test:e2e --grep administration
E2E_SHARDS=2 pnpm test:e2e      # two stacks instead of three
```

The `setup` project is a declared dependency of every other project, so every
shard, and a scoped run, seeds its database and logs in.

**Ports.** Shard k uses the 10-port block `E2E_PORT_BASE + 10k`: api +0, web +1,
worker health +2. The default base is **4800**, so shard 1 is 4810 / 4811 /
4812, shard 2 4820 / 4821 / 4822, and so on; the dashboard is on base + 94
(4894). 4800 is only the template's default: every app on a machine needs its
own base, set as `E2E_PORT_BASE` in the root `.env` (bases already taken by
sibling projects: 3970, 4300, 4400, 4500, 4600, 4700). Check a new base is free
with `lsof -iTCP -sTCP:LISTEN -P -n` first.

**Inputs.** These are the runner's only inputs, all optional, all set in the
root `.env` (commented examples in `.env.e2e.example`; nothing reads that file):
`E2E_PORT_BASE`, `E2E_DB_PREFIX` (default `{{name}}test`), `E2E_QUEUE_PREFIX`
(default `{{name}}e2e`), `E2E_SHARDS` (default 3), `E2E_ALLOWED_HOSTS` (default
`api.stripe.com`), plus `PUBLIC_HOSTNAME` for the hosts. Per-shard values such
as `E2E_API_PORT` or `E2E_NEO4J_DATABASE` are outputs the runner hands to each
Playwright process; setting them has no effect.

**Prerequisites:** Neo4j and Redis running locally, and `/etc/hosts` entries
pointing `{{name}}.test` and `api.{{name}}.test` at `127.0.0.1`.

**Watching a run:** `pnpm e2e:dash` (root) serves a control page on
`http://127.0.0.1:4894` (`E2E_PORT_BASE + 94`). Press **Run** and it lists every test first
(`playwright test --list`, a few seconds, no stack needed), then starts
`scripts/e2e.sh` and colours each row as its result arrives. See §8.

---

## 2. How it fits together

```
scripts/e2e.sh ──boots, per shard──► worker (migrates) + api + web ──► Playwright --shard=k/n
                                                               │
                     ┌─────────────────────────────────────────┘
                     ▼
  project "setup"  → tests/setup/seed.setup.ts
                       ├─ createNonAdministratorUser()   (tests/support/db.ts)
                       └─ loginAndSaveState() ×3         (tests/support/auth.ts)
                          → playwright/.auth/admin.json
                          → playwright/.auth/member.json
                          → playwright/.auth/admin-localhost.json  (same admin, cookie domain localhost)
                     ▼
  project "chromium-unauth" → tests/unauthenticated/*   (no storageState)
  project "chromium-smoke"  → tests/smoke/*             (admin storageState)
  project "chromium-auth"   → tests/authenticated/*     (admin storageState)
  project "chromium-pwa"    → tests/pwa/*               (admin-localhost storageState, baseURL http://localhost:<web port>)
```

| File | Role |
|---|---|
| `e2e.env.ts` | Ports, hosts, database and persona fixtures, read from the `E2E_*` values the runner hands each shard (defaults: shard 1). The single place any of them is named. |
| `scripts/e2e-db.mjs` | The only DDL in the suite: drop/create the test database, and poll until every migration has been applied. |
| `support/auth.ts` | `POST /auth/login` + `storageState`. No SSO branch, no dev-token shortcut. |
| `support/db.ts` | Read-only Cypher probes for assertions, and the non-administrator fixture. |
| `setup/seed.setup.ts` | The `setup` project. Seeds fixtures, saves one state per persona. |

---

## 3. The decisions that are not negotiable

Each of these encodes a failure that has already been paid for. Changing one
brings the failure back.

**Boot order: the worker starts ALONE, and the api waits for its migrations.**
The worker owns the migrator (a worker-only provider), and both the worker and
the api create fulltext indexes and constraints in `onModuleInit` with a
check-then-create pattern. Boot them together against a fresh database and both
see no index, both create it, and one of them dies with *"An equivalent index
already exists"* — intermittently, which is worse than always.

**Every e2e stack uses its own BullMQ queue prefix.** Redis is a single shared
instance, also used by other projects on the same machine. With a shared prefix
two stacks' workers (an e2e shard and the dev worker, or two shards) consume the
*same* queues: a job enqueued by one stack is executed by the other, against the
other stack's database. The symptom is an endpoint that returns 2xx (it only
enqueues) while nothing ever happens in the test database. Shard 1 uses
`E2E_QUEUE_PREFIX`, shard k appends k.

**The web app runs a PRODUCTION build, never `next dev`.** Under dev every route
cold-compiles on first hit — 15 to 110 seconds each — so a suite takes 45+
minutes and flakes on compile timeouts. A production build compiles once and
then serves in under a second.

**`E2E_BUILD=true` → `distDir: ".next-e2e"`** (shard k: `.next-e2e-s<k>`, through
`E2E_DIST_DIR` in `next.config.js`). The e2e builds must never touch the dev
server's `.next`; sharing it makes a running `next dev` 404 every route. The
api is built the same way into `apps/api/dist-e2e` (`tsconfig.e2e.json`), never
`dist` or `dist-worker`, and the workers run from `.e2e/api-cwd`, whose `dist`
links to that build.

**`RATE_LIMIT_ENABLED=false`.** The login route hard-codes a per-IP `@Throttle`
that the env-configured global throttlers cannot raise. A suite that logs in
repeatedly from `127.0.0.1` otherwise starts collecting 429s.

**`CORS_ORIGINS` includes `localhost`.** `navigator.serviceWorker` only exists in
a secure context, and a custom `/etc/hosts` name over plain http is not one — so
a PWA test has to load the same server through `http://localhost:<web port>`, and its
client-side api calls need that origin allowed. `E2E.webBaseLocalhost` is there
for exactly that.

**`fullyParallel: false` and `workers: 1`.** Each stack shares one seeded
database. Parallelism makes it non-deterministic.

**A spec file never depends on another file.** Shards split the suite by file,
so two files can land on different stacks with different databases. A spec that
reads data another file wrote passes in a one-stack run and fails sharded: seed
what a file needs in that file (or in the `setup` project).

**Playwright never starts servers.** There is no `webServer` block in
`playwright.config.ts`, on purpose. Adding one boots a second, unmigrated stack
on top of the real one.

**Teardown kills by captured PID or by port. Never by name pattern.**
`pkill -f node` and `killall node` match every project on the machine, not just
this one. `scripts/e2e.sh` captures each PID it spawns and frees only its own
ports, and only listeners that belong to this checkout (`ours()`: the command
line or the working directory is inside the repo, and not under
`.claude/worktrees/`); keep it that way.

**No stack reaches a third party.** The runner samples every established TCP
connection of each shard's api and worker every 2 seconds into
`.e2e/net-<k>.log`, and fails the run on any remote address outside loopback
that `E2E_ALLOWED_HOSTS` did not resolve to at start. An app that adds an
external service points it at a local fake in the runner's `FAKE_ENV`.

---

## 4. Sessions

`tests/support/auth.ts` authenticates through `POST /auth/login` with an e-mail
and a password, exactly as the login form does, and then plants the resulting
cookies into the Playwright context.

The cookies are planted rather than collected from the app's `Set-Cookie`
headers because the library marks its auth cookies `secure` whenever `NODE_ENV`
is `"production"` — and the e2e web server is a production build served over
plain http, so the browser would reject all of them. Playwright's cookie jar is
not subject to that rule. The **values** are still entirely the api's: the
token, the role ids and the module permissions all come out of the login
response, so a test that depends on a role is testing the role the api actually
granted.

Cookies are domain-scoped. A `storageState` saved for `{{name}}.test` does not
authenticate `http://localhost:<web port>`; pass `webBase` and `cookieDomain` to
`loginAndSaveState` to build a second state for that origin.

---

## 5. The two personas

| Persona | Where it comes from | Holds |
|---|---|---|
| **administrator** | Seeded by migration `apps/api/src/neo4j.migrations/20250901_004.ts` | The `Administrator` role on a platform membership (no company) |
| **member** | Created by `createNonAdministratorUser()` in `tests/support/db.ts` | `Company Administrator` in its own company. **Never** `Administrator`. |

The member is created with Cypher rather than through `POST /auth/register`
because registration is a multi-step flow — register, e-mail an activation code,
activate — whose first step fires a mail side effect and whose second step is
only reachable by reading the code back out of the database. Driving it would
make the suite depend on the registration mode and on an e-mail provider, to
obtain a fixture that is pure setup and not the thing under test. Its password
is not hashed in the suite either: the node copies `password` straight off the
seeded administrator, so both personas share one plaintext and neither the
suite nor the web app takes a bcrypt dependency.

`seed.setup.ts` asserts both role memberships and fails the whole run if either
is wrong, so a downstream refusal assertion can never pass for the wrong reason.

The administrator's credentials come from migration `20250901_004`. If you
change that migration's e-mail or password hash, override `E2E_ADMIN_EMAIL` and
`E2E_ADMIN_PASSWORD` in the root `.env` rather than editing `e2e.env.ts`.

---

## 6. Adding a spec

1. Decide the project. Unauthenticated flow → `tests/unauthenticated/`.
   Authenticated → `tests/smoke/`. A different persona → `test.use({
   storageState: "playwright/.auth/member.json" })` inside a `describe`.
2. Anchor on `data-testid`, not on copy. The library's forms and containers
   already ship them (`page-login-container`, `form-login-input-email`,
   `admin-index-companies`, …) and they survive rewording and translation.
3. Assert an **observable outcome** — an element, a response status, a row in
   the database via `testProbe()`. Never assert by waiting for a timeout.
4. Use fixed UUID literals for anything you seed. `randomUUID()` at module scope
   is regenerated when a worker restarts, which quietly breaks idempotency.
5. Direct Cypher is sanctioned **only** under `tests/`. Application code always
   goes through `AbstractRepository` / `AbstractService`.

---

## 7. Housekeeping

`playwright/.auth/*.json` holds **live session tokens**. It is gitignored, and it
must stay that way — never commit it and never attach it to a bug report.
The e2e build output (`apps/api/dist-e2e/`, `.next-e2e/`, `.next-e2e-s*/`) and the
runner's run directory `/.e2e/` (worker cwd, per-shard Playwright cwd, blob
reports, memory and network logs) are gitignored too.

---

## 8. The dashboard

`scripts/e2e-dashboard.mjs` is a dependency-free Node server on
`127.0.0.1:<E2E_PORT_BASE + 94>` (4894 by default; `E2E_DASH_PORT` overrides
it). It does not run
tests itself — it spawns `scripts/e2e.sh` and reads two things from it:

- the `==> [e2e] …` progress lines the runner prints, which drive the boot strip
  (free test ports → build packages → reset databases → worker → migrations →
  api → web build → web start → health → Playwright → teardown);
- an NDJSON file that `tests/reporters/dashboard-reporter.ts` appends to.
  `playwright.config.ts` attaches that reporter **only** when the dashboard sets
  `E2E_DASH_EVENTS`, so a plain `pnpm test:e2e` is unaffected.

Pressing **Run** makes two passes: `playwright test --list` (with
`E2E_DASH_LIST=1`, so the reporter enumerates without ending the run) paints
every test as pending in seconds, then the real run starts. **Stop** signals the
process group the dashboard created — the script *and* the Playwright it is
waiting on — and the runner's own `trap` frees every shard's ports. Nothing is
ever killed by name. The HTML report is served at `/report` when a run ends.

Optional: if a `e2e-coverage.md` exists at the repo root with entries shaped
`#### ID-01 · summary — ✅ …`, and test titles carry those ids, the dashboard
shows the description next to each row. Absent, it just says so once at start.

`pnpm e2e:dash:test` runs the parser tests, which are pinned against the real
`scripts/e2e.sh` and `playwright.config.ts` — add a phase there and the test
tells you to teach the dashboard about it.

Automation must call `scripts/e2e.sh` directly; the dashboard waits for a human.
