---
title: Testing the frontend
section: 04-frontend
---

Two suites. Vitest 5 with jsdom ships nine unit specs, all for the app shell, plus the
slow-test reporter's spec; Playwright
drives the real stack and ships fourteen specs plus a harness. The imbalance is
deliberate: the components under test almost all live in the package, and what an
application needs proved is that its routes, its gates and its session actually work.

## Vitest

`apps/web/vitest.config.ts` in full. The suite runs as two Vitest projects that share one
settings block:

- **`fast`** — `isolate: false`, so each worker imports the React and package graph (the
  `@carlonicora/nextjs-jsonapi` barrels, Base UI) once and reuses it across files. It
  collects `src/**/*.spec.{ts,tsx}` and `__tests__/**/*.spec.{ts,tsx}`, minus the isolated
  list.
- **`isolated`** — `isolate: true`, a fresh module registry per file, for every spec whose
  source contains `vi.mock(`, `vi.doMock(`, `vi.stubGlobal(`, `vi.resetModules(` or
  `modelRegistry.register(`. With a shared registry such a spec would swap a module or a
  global for every other file in the worker. `isolatedSpecs()` in
  `apps/web/vitest.isolation.ts` computes the list when the config loads, from the include
  roots; nobody keeps it by hand. The `vi.mock` calls in `vitest.setup.ts` run for every
  file alike and do not count. All nine shipped shell specs call `vi.mock`, so today they
  all run in `isolated`.

Only `*.spec.*` runs. A file named `*.test.ts(x)` is never collected.

| Setting | Value | Note |
|---|---|---|
| `plugins` | `[react()]` from `@vitejs/plugin-react` | JSX transform |
| `css.postcss` | `{}` | PostCSS disabled in tests, so Tailwind plugin resolution cannot fail the run |
| `globals` | `true` | `describe`/`it`/`expect` without imports; `vi` is still imported from `vitest` |
| `environment` | `"jsdom"` | Component tests are possible out of the box |
| `setupFiles` | `["./vitest.setup.ts"]` | |
| `pool` | `"forks"` | Each worker is a child process |
| `restoreMocks`, `unstubEnvs`, `unstubGlobals` | `true` | Spies, `vi.stubEnv` and `vi.stubGlobal` are undone after every test, so nothing bleeds across files in a shared worker |
| `sequence.shuffle` | `true` | File and test order are random on every run, so a cross-file leak fails loudly; reproduce with `--sequence.seed=<n>` |
| `silent` / `onConsoleLog` | `true` / `() => false` | Console output suppressed |
| `reporters` | `["default", "./vitest.slow-tests.reporter.ts"]` | The default output, then every test slower than one second (`VITEST_SLOW_TEST_MS` overrides), slowest first. Report only, never changes the exit code |
| `coverage` | v8, `text`/`json`/`html`, includes `src/**`, excludes specs, `.d.ts` and barrels | |
| `server.deps.inline` | `[/@carlonicora\/nextjs-jsonapi/]` | Inlines the workspace package so CI cannot silently test a pre-bundled npm build instead |
| `resolve.alias` | `@` → `./src` | Matches `apps/web/tsconfig.json` |

No Vitest config in the repository lets an empty run pass: an include that matches nothing
fails `pnpm test` instead of reporting green with zero files.

`apps/web/vitest.setup.ts` imports `@testing-library/jest-dom/vitest`, registers two hooks
for every file, and then mocks:

- `beforeEach` removes every `<style>` tag from `document.head`. The package's components
  barrel injects sonner and vaul rules on import, and jsdom's `getComputedStyle`
  re-matches every injected rule per element, which slows role queries.
- `afterEach(cleanup)` from React Testing Library. RTL registers its own auto-cleanup once
  per module evaluation, which under `isolate: false` means once per worker, so later
  files would keep the previous test's DOM.


| Target | Mock |
|---|---|
| `shepherd.js/dist/css/shepherd.css` | `{}` — the package's components barrel re-exports the onboarding context, which imports that CSS |
| `next/navigation` | `useRouter` (six stubs), `usePathname` → `"/"`, `useSearchParams` → empty, `useParams` → `{}`, `redirect`, `notFound` |
| `next-intl` | `useTranslations` → identity, `useLocale` → `"en"`, `useNow`, `useTimeZone` → `"UTC"`, `useFormatter` |
| `next-intl/navigation` | `createNavigation` returning `Link`, a router, `usePathname` and `redirect` |
| `next/headers` | `cookies()` with the five accessors, `headers()` → an empty `Headers` |
| `window.matchMedia` | Always `matches: false`, with both listener APIs |
| `ResizeObserver`, `IntersectionObserver` | Class stubs |
| `window.scrollTo`, `Element.prototype.scrollIntoView` | `vi.fn()` |
| Pointer capture (`hasPointerCapture`, `setPointerCapture`, `releasePointerCapture`) | `vi.fn()` |
| `crypto.randomUUID` | Polyfilled when absent |

The file deliberately does **not** re-export the package's testing utilities, so the
package is not loaded before the mocks are applied. Import
`@carlonicora/nextjs-jsonapi/testing` — `MockJsonApiProvider`, `renderWithProviders`,
`createMockApiData`, `screen` — directly in each spec.

**Nine unit specs ship, all for the app shell**, each in a `__tests__` directory beside
the code it covers: `apps/web/src/__tests__/proxy.spec.ts`,
`apps/web/src/app/__tests__/layouts.spec.tsx`,
`apps/web/src/app/__tests__/oauth-authorize.spec.tsx`,
`apps/web/src/features/common/components/session/__tests__/AppShell.spec.tsx`,
`apps/web/src/features/common/components/session/__tests__/requireAdministrator.spec.ts`,
`apps/web/src/features/common/components/skeletons/__tests__/skeletons.spec.tsx`,
`apps/web/src/features/common/components/wrappers/__tests__/TrialBlockingWrapper.spec.tsx`,
`apps/web/src/i18n/__tests__/request.spec.ts` and
`apps/web/src/utils/__tests__/metadata.spec.ts`. No feature component has a spec. The tenth
spec, `apps/web/src/lib/vitest-slow-tests.reporter.spec.ts`, covers the slow-test reporter.
The second include glob points at a tests directory beside the config that does not exist.

## Playwright

### `apps/web/playwright.config.ts`

| Setting | Value | Why |
|---|---|---|
| `testDir` | `apps/web/tests` | |
| `timeout` | 120000 | A first navigation against a freshly booted stack pays for lazy schema work and a cold first paint |
| `fullyParallel` | `false` | Each stack shares one seeded database. A sharded run splits the suite by file, so a spec file must never depend on data another file wrote |
| `workers` | `1` | Same reason |
| `forbidOnly` / `retries` | CI-only | |
| `reporter` | `html` (never auto-opened), plus the dashboard reporter when `E2E_DASH_EVENTS` is set. In a sharded run, where `scripts/e2e.sh` sets `E2E_BLOB_DIR` per shard, a `blob` report into that directory plus `list` instead; the runner merges the blobs into one HTML report | Configured here rather than as a CLI flag, because `--reporter=` replaces the whole list and cannot carry the html options |
| `use.baseURL` | `E2E.webBase` | |
| `use.trace` | `on-first-retry` | |
| `use.actionTimeout` | 15000 | |
| `webServer` | **absent, on purpose** | The stack belongs to `scripts/e2e.sh`. Adding one boots a second, unmigrated stack on top of the real one |

Five projects:

| Project | Test directory | Session | Depends on |
|---|---|---|---|
| `setup` | `apps/web/tests/setup/seed.setup.ts` | — | — |
| `chromium-unauth` | `apps/web/tests/unauthenticated` | none | `setup` |
| `chromium-smoke` | `apps/web/tests/smoke` | administrator | `setup` |
| `chromium-pwa` | `apps/web/tests/pwa` | administrator bound to `localhost`, with `baseURL` on the localhost origin | `setup` |
| `chromium-auth` | `apps/web/tests/authenticated` | administrator | `setup` |

Every project declares `setup` as a dependency, so a scoped run still seeds and logs in.

`chromium-pwa` is separate for two reasons: `navigator.serviceWorker` exists only in a
secure context, which a custom hosts-file name over plain HTTP is not — so the same server
has to be reached as `localhost` — and the worker is a *caching* worker that intercepts
fetches, so enabling it under every other test would change navigation behaviour those
tests were verified without.

### The specs

**`apps/web/tests/unauthenticated/login.spec.ts`** — two tests: "renders the login form"
and "rejects bad credentials and stays on the login page". Its header is the exemplar
note for unauthenticated flows, and it documents a real trap: `FormFieldWrapper` puts the
same `data-testid` on the field wrapper `div` **and** on the `input` inside it, so
`getByTestId` resolves to two elements and strict mode fails. Anchor on
`input[data-testid=…]`.

**`apps/web/tests/unauthenticated/auth-guards.spec.ts`** — five tests in two groups. The
session gate: "an unauthenticated visit to /administration is redirected to /login" (the
assertion is on `/administration` because `/` is exempt) and "/logout without a session
leaves the logout page without an error". The `(auth)` pages: "/register renders the
registration form", "/reset/<code> renders the password reset page", and
"/activation/<unknown code> reports the failure instead of hanging".

**`apps/web/tests/unauthenticated/auth-api-contract.spec.ts`** — six table-driven cases
against `POST /auth/login`: an invalid email format, a missing password, a missing email,
a non-string email and a wrong JSON:API resource type are all 400; well-formed but unknown
credentials are 401, not 400.

**`apps/web/tests/unauthenticated/users-api-contract.spec.ts`** — four tests in two
groups, driving the API directly. Authentication: `/users/me/full` and `/users/:userId`
refused without a token. Tenant isolation: an unknown id is 404 for the platform
administrator, and a company member cannot read a user outside its company. Two protocol
facts are recorded in comments: a NestJS `POST` returns 201, not 200, and the library's
JWT guard answers a missing bearer with 403, not 401.

**`apps/web/tests/smoke/app.smoke.spec.ts`** — the exemplar authenticated spec and the
highest-value file in the suite. Two tests assert the home page and the administration
index render for an administrator; the third uses the member `storageState` and proves the
`(admin)` group refuses a non-administrator — on the index **and** on a child route,
checking that none of the `admin-index-*` testids rendered and that the refusal is not a
redirect to `/login`. The gate lives in each page's `requireAdministrator` call, so the
refusal it looks for is the `errors.404` copy that
`apps/web/src/app/[locale]/(admin)/not-found.tsx` renders inside the app frame.

**`apps/web/tests/smoke/admin.smoke.spec.ts`** — nine route smokes generated from a table.

**`apps/web/tests/authenticated/users-management.spec.ts`** — three tests: the user list
shows both seeded personas; search narrows it; and logout clears the
`token` and `refreshToken` cookies.

**`apps/web/tests/pwa/service-worker.spec.ts`** — one test. It waits for
`navigator.serviceWorker.ready`, polls until `/offline` is in the cache (the precache, not
just the registration), goes offline, navigates to `/administration`, asserts the offline
heading renders while the address bar keeps the requested URL, then clicks Try Again and
asserts the real page comes back.

### The support modules

| File | Role |
|---|---|
| `apps/web/tests/e2e.env.ts` | Ports, hosts, database name and both persona fixtures. The single place any of them is named. Reads the `E2E_*` values `scripts/e2e.sh` hands each shard's Playwright process, and the repo-root `.env` beneath them; the defaults are shard 1's (`E2E_PORT_BASE + 10` onwards, `E2E_DB_PREFIX`) |
| `apps/web/tests/support/auth.ts` | `login()` against `POST /auth/login`, and `loginAndSaveState()` which plants cookies and hydrates localStorage |
| `apps/web/tests/support/db.ts` | `testProbe()` read-only Cypher, `num()` for neo4j integers, and `createNonAdministratorUser()` |
| `apps/web/tests/support/smoke.ts` | `smokeTest(route)` — renders, no failing same-stack request, nothing unexpected on `console.error` — plus the global console allowlist |
| `apps/web/tests/support/actions.ts` | `gotoWithRetry(page, url, ready)` — navigate and retry up to five times while a cold route warms |
| `apps/web/tests/setup/seed.setup.ts` | The `setup` project: the fixture, three logins, two role assertions |
| `apps/web/tests/scripts/e2e-db.mjs` | The only DDL in the suite: drop and create the test database, and poll until every migration file has a matching node |
| `apps/web/tests/reporters/dashboard-reporter.ts` | Appends NDJSON events for the dashboard |

### The two personas

| Persona | Origin | Holds |
|---|---|---|
| administrator | Seeded by a migration in `apps/api/src/neo4j.migrations` | The `Administrator` role on a platform membership, and no company |
| member | `createNonAdministratorUser()` in `apps/web/tests/support/db.ts` | `Company Administrator` in its own company. Never `Administrator` |

The member is created with Cypher rather than through registration because registration is
a multi-step flow — register, mail an activation code, activate — whose first step fires a
mail side effect and whose second is only reachable by reading the code back out of the
database. Driving it would make the suite depend on the registration mode and on a mail
provider, to obtain a fixture that is pure setup. Its password is not hashed either: the
node copies `password` straight off the seeded administrator, so both personas share one
plaintext and the suite takes no bcrypt dependency. Every node is `MERGE`d on a fixed id,
so re-running `setup` duplicates nothing.

The seed project asserts **both** role memberships and fails the whole run if either is
wrong, so a downstream 403 assertion can never pass for the wrong reason.

### Why cookies are planted rather than collected

`loginAndSaveState` authenticates through the real `POST /auth/login` and then writes the
cookies into Playwright's jar itself. The reason is mechanical: the library marks its auth
cookies `secure` whenever `NODE_ENV` is `"production"`, and the e2e web server is a
production build served over plain HTTP — so the browser would reject every `Set-Cookie`
the app emits. Playwright's cookie jar is not subject to that rule.

The **values** are still entirely the API's: the token, the role ids and the feature ids
all come out of the login response, so a test that depends on a role is testing the role
the API actually granted. The encodings mirror
`apps/web/src/server-actions/auth-cookies.ts` exactly. Module permissions are not
planted: `ServerSession` reads them from the API (`users/me/full`).

Two further details the file records. Planting cookies alone produces a half-authenticated
session — the server sees it, but every client component reads the user from a persisted
atom that is still null, so role-gated *client* chrome never renders while server-gated
routes work fine. `loginAndSaveState` therefore also fetches the full-user endpoint and writes the
dehydrated user into `localStorage`, from a page already on the target origin, because
`storageState` only records origins the context visited. And it performs one real
navigation before saving, failing loudly if the planted session lands on `/login`.

Cookies are domain-scoped, which is why the administrator is logged in twice — once for
the custom host, once for `localhost` — and why `chromium-pwa` needs its own state file.

## `scripts/e2e.sh`

`pnpm test:e2e` runs it; any argument is forwarded verbatim to `playwright test`. A full
run starts **three isolated stacks** (shards) and gives each `--shard=k/3` of the spec
files; any argument starts one stack instead, and `E2E_SHARDS=n` overrides either. The
sequence, each step announced with an `==> [e2e]` line the dashboard parses:

1. **Read the inputs**, from the environment, else the root `.env`, else the defaults
   (commented in `.env.e2e.example`): `E2E_PORT_BASE` (4800), `E2E_DB_PREFIX`
   (`{{name}}test`), `E2E_QUEUE_PREFIX` (`{{name}}e2e`), `E2E_SHARDS` (3),
   `E2E_ALLOWED_HOSTS` (`api.stripe.com`) and `PUBLIC_HOSTNAME` for the hosts. There is no
   separate e2e environment file.
2. **Lay out the shards.** Shard k uses the 10-port block `E2E_PORT_BASE + 10k`: api +0,
   web +1, worker health +2 (shard 1: 4810 / 4811 / 4812 by default). Shard 1's database
   and queue prefix are the two prefixes; shard k appends k. Shard 1's web build goes to
   `.next-e2e` and its Playwright runs from `apps/web`; shard k builds into
   `.next-e2e-s<k>` and runs Playwright from `.e2e/s<k>`, because `playwright/.auth` is
   relative to the working directory. Every app on one machine needs its own
   `E2E_PORT_BASE`; 4800 is only the template's default.
3. **Free this checkout's ports**, touching only processes `LISTENING` on them
   (`-sTCP:LISTEN` is load-bearing: without it `lsof` also matches sockets whose *foreign*
   port is that number — a browser tab, a keep-alive curl). A listener is killed only when
   `ours()` says it belongs to this checkout: its command line names the repo or its
   working directory is inside it, and neither is under **.claude/worktrees/**. Any other
   listener stops the run with its pid printed.
4. **Resolve the allowed hosts** once, into `.e2e/allowed-hosts`.
5. **Build the workspace packages** with `turbo run build --filter=...^<app>` for both
   apps — "everything the app depends on, but not the app itself", so it adapts to whatever
   packages the project has. Cached, so a no-op after the first run.
6. **Recreate every shard's test database**, empty, through the database helper, which
   polls until the dropped database is gone before creating it again.
7. **Build the api once and the web app once per shard**, in parallel: the api with
   `nest build -p tsconfig.e2e.json` into the api's `dist-e2e` directory, never the dev `dist`; each
   web build with `E2E_BUILD=true`, its `E2E_DIST_DIR` and its `NEXT_PUBLIC_*` values
   exported *before* the build because they are inlined at build time.
8. **Start each worker alone**, from `.e2e/api-cwd` (its `dist` links to the e2e build,
   because the migrator reads `<cwd>/dist/neo4j.migrations`), and wait, for up to 180
   seconds per shard, until the `:Migration` count matches the migration files on disk.
   The network sampler starts with the workers.
9. **Start each API** with `RATE_LIMIT_ENABLED=false` and a `CORS_ORIGINS` list carrying
   both the custom host and `localhost`, then **each web app** with `next start`.
10. **Wait for every origin** to answer with `curl --retry`.
11. **Run Playwright**, one process per shard, forwarding any arguments; each writes a
    blob report, and the runner merges them into the web app's `playwright-report` directory. It prints
    each shard's exit code and time, and the peak memory per shard.
12. **Check the network.** Every 2 seconds the sampler records each shard's api and
    worker process trees' established TCP connections into `.e2e/net-<k>.log`. Any remote
    address outside loopback that the allowed hosts did not resolve to fails the run,
    even when every test passed.
13. **Tear every stack down** on exit — the `EXIT` trap — by killing each captured PID's
    process tree and freeing this run's ports.

The worker health port is reserved and freed but never polled: exposing it requires the
app to opt in through the bootstrap options, and the template does not. The migration
check is the worker's real readiness signal.

## `pnpm e2e:dash`

`scripts/e2e-dashboard.mjs` is a dependency-free Node server on `127.0.0.1:4894`
(`E2E_PORT_BASE + 94`; `E2E_DASH_PORT` overrides it). It does
not run tests — it spawns `scripts/e2e.sh` and reads two streams:

- the `==> [e2e] …` lines, which drive a boot strip: free ports → build packages → reset
  databases → worker → migrations → api → web build → web start → health → Playwright →
  teardown;
- an NDJSON file the dashboard reporter appends to, which drives the per-test rows.

Pressing **Run** makes two passes. First `playwright test --list` with `E2E_DASH_LIST=1`,
which needs no stack and takes seconds, so every test is painted as pending during the
three-to-five-minute boot; the reporter suppresses its run-end event in that pass so the UI
does not believe the run finished. Then the real run.

**Stop** signals the process group the dashboard created — the script *and* the Playwright
it is waiting on. Signalling the script alone is not enough: bash defers a trap until its
current foreground command returns, so nothing would happen during the Playwright phase.
Nothing is ever killed by name.

The HTML report is served at `/report` when a run ends. `pnpm e2e:dash:test` runs the
parser tests, which are pinned against the real runner script and the Playwright config —
add a boot phase and the test tells you to teach the dashboard about it.

Automation should call `scripts/e2e.sh` directly; the dashboard waits for a human.

## The decisions that are not negotiable

`apps/web/tests/README.md` §3 lists them, each encoding a failure already paid for. In
short, with the failure each prevents:

| Decision | Failure it prevents |
|---|---|
| The worker starts **alone**, and the API waits for its migrations | Worker and API both create the same index in `onModuleInit` against a fresh database, and one dies with "an equivalent index already exists" — intermittently |
| Every e2e stack uses its **own** queue prefix | Redis is shared, so two stacks' workers (an e2e shard and the dev worker, or two shards) consume the same queues: a job enqueued by one stack executes against the other's database, while the endpoint that only enqueues returns 2xx |
| The web app runs a **production build** | Under `next dev` every route cold-compiles on first hit (15–110s), so the suite takes 45+ minutes and flakes on compile timeouts |
| `E2E_BUILD=true` → a separate build directory per shard, and the api in `dist-e2e` | The e2e build clobbers a running dev server's output and it 404s every route |
| `RATE_LIMIT_ENABLED=false` | The login route's hard-coded per-IP throttle, which the env-configured throttlers cannot raise, turns repeated logins from one address into 429s |
| `CORS_ORIGINS` includes `localhost` | The PWA test loads the same server through `localhost` for a secure context, and its client-side API calls need that origin allowed |
| `fullyParallel: false`, `workers: 1` | One shared seeded database per stack; parallelism makes results depend on timing rather than behaviour |
| A spec file never depends on another file | Shards split the suite by file, so data one file wrote is on another stack's database |
| Playwright **never** starts servers | A `webServer` block boots a second, unmigrated stack on top of the real one |
| Teardown kills by **captured PID or port**, never by name pattern, and only this checkout's listeners | A name pattern matches every project on the machine, not just this one; a port check without `ours()` kills a git worktree's or another project's run |
| No stack reaches a third party | The network check fails the run on any address outside loopback and `E2E_ALLOWED_HOSTS` |

Read that file before writing the third spec. It also carries the housekeeping rules —
the saved session states hold live tokens and are gitignored — and the six-point checklist
for adding a spec: pick the project, anchor on `data-testid` rather than copy, assert an
observable outcome rather than a timeout, use fixed UUID literals for anything you seed,
and keep direct Cypher inside the tests directory only.

## Where to look

| File | Why |
|---|---|
| `apps/web/tests/README.md` | The decisions, in full, with their reasoning |
| `apps/web/vitest.config.ts` | The `fast` and `isolated` projects, the jsdom setup, the include globs and the package inlining |
| `apps/web/vitest.isolation.ts` | The isolation rule and the scan that computes the `isolated` list |
| `apps/web/vitest.setup.ts` | Every global mock a component spec inherits, the `<style>` strip and the RTL cleanup |
| `apps/web/playwright.config.ts` | The five projects, the per-shard blob reporter and the absent `webServer` |
| `apps/web/tests/e2e.env.ts` | Ports, hosts, database and both personas |
| `apps/web/tests/support/auth.ts` | Why cookies are planted, and the localStorage hydration |
| `apps/web/tests/support/db.ts` | The non-administrator fixture and its Cypher |
| `apps/web/tests/smoke/app.smoke.spec.ts` | The exemplar authenticated spec |
| `scripts/e2e.sh` | The whole runtime, with the reasoning inline |
| `scripts/e2e-net-check.mjs` | The allowed-hosts resolution and the network check |
| `scripts/e2e-dashboard.mjs` | The two passes, the boot strip and the stop semantics |

## Gaps and drift

- No feature component spec ships in `apps/web`; the suite covers the shell only.
- `apps/web/package.json` maps `"typecheck": "eslint ."`, so nothing in the app runs
  `tsc --noEmit`. Combined with `strict: false` in `apps/web/tsconfig.json`, type errors
  are not a gate.
- Only `.spec.*` is collected. A `*.test.*` file copied in from an older project is
  silently never run; rename it.
- Four routes under `(admin)`, plus `/administration/rbac/roles`, are not smoked, and none
  of the `(main)/(foundations)` routes — settings, roles, notifications, token usage — has
  any coverage at all.
- The smoke console allowlist permits every message matching `WebSocket`, because the e2e
  stack has no realtime server. A genuine socket regression would be invisible.
- I did not run either suite, and did not examine `apps/web/tests/reporters/dashboard-reporter.ts`
  or `apps/web/tests/scripts/e2e-db.mjs` beyond their documented contracts.
