---
title: Testing strategy
section: 08-workflow
---

What this application actually tests on day zero, stated without flattery. The
pyramid has a base and almost no middle: **`apps/api` ships no spec for
application code**, `packages/shared` none either — each ships only the spec of
its slow-test reporter — and `apps/web` ships nine, all for the application
shell — the proxy, the layouts, the OAuth authorize page, `AppShell`,
`requireAdministrator`, the skeletons, `TrialBlockingWrapper`, locale
resolution and the metadata helper — plus its own reporter spec. No Vitest
config lets an empty run pass, so a broken include fails instead of staying
green. `pnpm test` on a freshly scaffolded app proves the shell holds and
nothing about any feature.

The coverage that does exist comes from two places: the Playwright end-to-end
suite under `apps/web/tests/`, which drives the real stack, and the two
framework packages' own Vitest suites, which the monorepo `pnpm test` runs
because both are workspace members.

## What runs where

| Suite | Config | Files today |
|---|---|---|
| `apps/api` unit | `apps/api/vitest.config.ts` | one, for the slow-test reporter |
| `apps/api` integration | `apps/api/vitest.e2e.config.ts` | none (the suite fails until one exists) |
| `apps/web` unit and component | `apps/web/vitest.config.ts` | nine for the shell, one for the slow-test reporter |
| `packages/shared` unit | `packages/shared/vitest.config.ts` | one, for the slow-test reporter |
| `packages/nestjs-neo4jsonapi` | `packages/nestjs-neo4jsonapi/vitest.config.ts` | hundreds of specs |
| `packages/nextjs-jsonapi` | `packages/nextjs-jsonapi/vitest.config.ts` | dozens of specs |
| End-to-end | `apps/web/playwright.config.ts` | nine spec files |

## The four app-side Vitest configurations

Rules common to all four: only `*.spec.*` is collected (a `*.test.*` file never
runs), and every config has `reporters: ["default",
"./vitest.slow-tests.reporter.ts"]`, which appends every test slower than one
second (`VITEST_SLOW_TEST_MS` overrides), slowest first, without changing the
exit code. The reporter file is byte-identical in every workspace that runs
Vitest, and each has a spec for it.

### `apps/api/vitest.config.ts`

Two Vitest projects sharing one settings block. **`fast`** runs `isolate:
false`, so each worker imports the NestJS DI graph once and reuses it across
files; **`isolated`** gives a fresh module registry per file to every spec whose
source contains `vi.mock(`, `vi.doMock(`, `vi.stubGlobal(`, `vi.resetModules(`
or `modelRegistry.register(` — each of those would otherwise swap a module or a
global for every other file in the worker. `apps/api/vitest.isolation.ts`
computes that list when the config loads; nobody keeps it by hand.

Shared settings: Node environment, `globals: true`, setup file
`apps/api/vitest.setup.ts` (which imports `reflect-metadata` and mocks the
NestJS `Logger`), `pool: "forks"`, `restoreMocks`, `mockReset`, `unstubEnvs`,
`unstubGlobals` and `sequence.shuffle` — file and test order are random on every
run, so a test that leans on another's leftovers fails loudly. Includes
`src/**/*.spec.ts` and `scripts/**/*.spec.ts`. Coverage is v8 over
`src/**/*.ts`, excluding specs, declaration files, barrels and
`apps/api/src/main.ts`. `testTimeout` is 30 s.

### `apps/api/vitest.e2e.config.ts`

The same SWC plugin and the same setup file, one project, but includes
`test/**/*.e2e-spec.ts` and raises `testTimeout` to 60 s. `apps/api` declares
`testcontainers` and `supertest` as devDependencies, which is what this config
exists to run. That directory itself does not exist yet — create it with the
first spec; until then `pnpm test:e2e:api` fails with "No test files found".

### `apps/web/vitest.config.ts`

The same `fast` / `isolated` split and the same isolation rule
(`apps/web/vitest.isolation.ts`, byte-identical to the api's), with jsdom,
`@vitejs/plugin-react` and setup file `apps/web/vitest.setup.ts`. The shared
settings match the api's except `mockReset`. PostCSS is disabled in tests to
avoid plugin resolution. `server.deps.inline` inlines
`@carlonicora/nextjs-jsonapi` so CI exercises the workspace build rather than a
pre-bundled npm copy.

The include globs are:

```
["src/**/*.spec.{ts,tsx}", "__tests__/**/*.spec.{ts,tsx}"]
```

The convention in `apps/web/CLAUDE.md` is `<Entity>.spec.tsx` inside a
feature's __tests__ folder, which the first glob covers.

`apps/web/vitest.setup.ts` is where the environment is faked: `next/navigation`,
`next-intl`, `next-intl/navigation` and `next/headers` are mocked module-wide,
`matchMedia`, `ResizeObserver`, `IntersectionObserver`, `scrollTo`,
`scrollIntoView`, the pointer-capture methods and `crypto.randomUUID` are
stubbed, and the Shepherd stylesheet import is neutralised. It also strips the
`<style>` tags the package's components barrel injects before every test, and
calls React Testing Library's `cleanup` after every test, because under
`isolate: false` RTL's own auto-cleanup registers only once per worker. A
component test inherits all of it.

### `packages/shared/vitest.config.ts`

Node environment, one project, includes `src/**/*.spec.ts` and
`scripts/**/*.spec.ts`. Its one spec covers the slow-test reporter.

## `oxc: false`, and why it is not optional

Both `apps/api` configs, and `packages/nestjs-neo4jsonapi/vitest.config.ts`, set
`oxc: false` at the top level and hand the TypeScript transform to
`unplugin-swc`.

Vitest 4 replaced esbuild with Oxc as its built-in transformer. Oxc does not
implement `emitDecoratorMetadata`, and it runs *after* `unplugin-swc` —
overwriting SWC's `design:paramtypes` with a same-length array of `undefined`s.
Anything that resolves a dependency through `Reflect.getMetadata` — which is
every NestJS constructor injection — then sees undefined tokens and fails in
ways that point at the wrong thing. `unplugin-swc`'s own `esbuild: false` no
longer covers this, so Oxc has to be switched off explicitly.

Consequence: **a NestJS test file added to a config without `oxc: false` will
fail on DI, not on its assertions.** `apps/web` and `packages/shared` do not set
it and do not need it; neither uses decorators.

## The end-to-end suite

This is the real coverage. It boots the actual stack — a freshly recreated,
freshly migrated, freshly seeded Neo4j database, the worker, the api, and a
production build of the web app — and drives it through a browser.
`apps/web/tests/README.md` is the full guide; what follows is the inventory.

`scripts/e2e.sh` owns the runtime. Playwright starts no servers: there is no
`webServer` block in `apps/web/playwright.config.ts`, on purpose. A full run
starts three isolated stacks and gives each a shard of the spec files
(`--shard=k/3`); a scoped run starts one. Shard k runs on its own ports
(`E2E_PORT_BASE + 10k` for the api, + 1 web, + 2 reserved for worker health:
4810 / 4811 / 4812 for shard 1 with the default base 4800), its own database and
its own Redis queue prefix, so no stack collides with `pnpm dev` or with another
shard. Every app on one machine sets its own `E2E_PORT_BASE` in the root `.env`.
`fullyParallel: false` and `workers: 1` are deliberate — each stack shares one
seeded database — and because shards split by file, no spec file may depend on
data another file wrote. The run also fails when an api or worker process
reaches any host outside loopback other than `E2E_ALLOWED_HOSTS` (default
`api.stripe.com`).

### Projects

| Project | Directory | Session |
|---|---|---|
| `setup` | `apps/web/tests/setup/seed.setup.ts` | creates fixtures, saves one storage state per persona |
| `chromium-unauth` | `apps/web/tests/unauthenticated/` | none |
| `chromium-smoke` | `apps/web/tests/smoke/` | administrator |
| `chromium-auth` | `apps/web/tests/authenticated/` | administrator |
| `chromium-pwa` | `apps/web/tests/pwa/` | administrator, on `localhost` |

`setup` is a declared dependency of every other project, so a scoped run still
seeds and logs in. The PWA project uses a different base URL because
`navigator.serviceWorker` exists only in a secure context — HTTPS, or the
literal hostname `localhost` — and the stack serves plain HTTP on the custom
host.

### Every spec the template ships

| Spec | Covers |
|---|---|
| `apps/web/tests/unauthenticated/login.spec.ts` | the login form renders; bad credentials are rejected and the page does not navigate |
| `apps/web/tests/unauthenticated/auth-guards.spec.ts` | an unauthenticated `/administration` visit redirects to `/login`; `/logout` without a session does not error; `/register` renders; `/reset/<code>` renders; an unknown activation code reports failure instead of hanging |
| `apps/web/tests/unauthenticated/auth-api-contract.spec.ts` | six table-driven `POST /auth/login` cases against the api directly — invalid email format, missing password, missing email, non-string email, wrong JSON:API resource type, and unknown-but-well-formed credentials returning 401 rather than 400 |
| `apps/web/tests/unauthenticated/users-api-contract.spec.ts` | `/users/me/full` and `/users/:userId` refuse an anonymous request; an unknown id is 404 for the platform administrator; a company member cannot read a user outside its company |
| `apps/web/tests/smoke/app.smoke.spec.ts` | the home page and the administration index render for an administrator; the `(admin)` route group answers a non-administrator with the in-frame 404, on the index and on a child route |
| `apps/web/tests/smoke/admin.smoke.spec.ts` | nine `(admin)` routes render, issue no failing same-stack request and throw nothing in the browser: the index, users, companies, rbac, products, ai-connections, token-usage, howtos, waitlist |
| `apps/web/tests/authenticated/users-management.spec.ts` | the users list shows both seeded personas; search narrows it; logout clears the session cookies |
| `apps/web/tests/pwa/service-worker.spec.ts` | a failed navigation falls back to `/offline` and recovers on retry |

Supporting files, not specs: `apps/web/tests/e2e.env.ts` (the single place ports,
hosts, database and personas are named), `apps/web/tests/support/auth.ts`,
`apps/web/tests/support/db.ts`, `apps/web/tests/support/actions.ts`,
`apps/web/tests/support/smoke.ts`, `apps/web/tests/scripts/e2e-db.mjs` (the only
DDL in the suite) and `apps/web/tests/reporters/dashboard-reporter.ts`.

## Running each suite

| Command | Runs |
|---|---|
| `pnpm test` | `turbo run test --concurrency=1` — every workspace's Vitest suite, including both packages, one workspace at a time |
| `pnpm test:watch` | the same in watch mode |
| `pnpm test:cov` | the same with v8 coverage |
| `pnpm --filter {{name}}-api test` | the api unit suite only |
| `pnpm --filter {{name}}-web test` | the web suite only |
| `pnpm test:e2e:api` | `turbo run test:e2e` — the api integration config |
| `pnpm test:e2e` | `scripts/e2e.sh` — three sharded stacks plus Playwright |
| `pnpm e2e:dash` | the e2e control page on port 4894 (`E2E_PORT_BASE + 94`) |

Any argument to `pnpm test:e2e` is forwarded verbatim to `playwright test` and
runs one stack, so a run can be scoped to a project, a file or a title.
`E2E_SHARDS=n` sets the number of stacks.

`--concurrency=1` exists because every suite already parallelises internally:
running several workspaces' suites at once oversubscribes the CPU until
wall-clock timeouts fire. A second run that must not replay turbo's cache is
`turbo run test --force --concurrency=1`; a shuffle failure reproduces with
`--sequence.seed=<n>`, the seed Vitest prints.

**Prerequisites for the e2e suite:** Neo4j and Redis running locally, and
`/etc/hosts` entries for `{{name}}.test` and `api.{{name}}.test`.

## Where the line sits

Given what ships, the honest division of labour is:

- **Package suites** own the framework: descriptors, serialisation, repository
  query building, the registries, the guards, the UI primitives. You inherit
  that coverage; do not re-test it.
- **End-to-end specs** own everything the application itself does. They are the
  only thing that proves a route renders, a guard holds, or a DTO rejects a
  malformed body.
- **Unit and component specs** are the gap, apart from the nine that pin the
  web shell. Add them where a pure function or a
  presentational component has branches an end-to-end spec cannot reach
  cheaply — a Cypher builder, a formatter, a permission predicate, a component
  with several states.

Write the third e2e spec by reading `apps/web/tests/README.md` first; it
documents the fixtures, the personas and the rules the suite depends on to stay
deterministic.

## Where to look

| File | What it settles |
|---|---|
| `apps/web/tests/README.md` | The full end-to-end guide: runtime, fixtures, personas, how to add a spec |
| `apps/web/playwright.config.ts` | Projects, storage states, why there is no `webServer` block |
| `scripts/e2e.sh` | The whole e2e runtime: inputs, shard layout, builds, boot order, network check, teardown |
| `apps/web/tests/e2e.env.ts` | The one place ports, hosts, database and personas are named |
| `apps/api/vitest.config.ts` | The api unit config, its `fast` and `isolated` projects, and the `oxc: false` comment |
| `apps/api/vitest.isolation.ts` | The isolation rule and the scan that computes the `isolated` list |
| `apps/api/vitest.e2e.config.ts` | The api integration config |
| `apps/web/vitest.config.ts` | The jsdom config, its two projects and its include globs |
| `apps/web/vitest.setup.ts` | Every mock a component test inherits |
| `packages/shared/vitest.config.ts` | Node config, `*.spec.ts` only, and the slow-test reporter |
| `turbo.json` | Which tasks are cached, and what each one depends on |

## Gaps and drift

- No spec for application code exists in `apps/api` or `packages/shared`, and
  the web app's nine cover only the shell. Every claim about "the test suite" in
  a shipped document refers to the two packages' suites plus those nine.
- `apps/api/vitest.e2e.config.ts` includes `test/**/*.e2e-spec.ts`, but
  `apps/api` has no test directory. The config, the `testcontainers`
  dependency and the `supertest` dependency are all installed for a suite that
  does not exist yet.
- `"typecheck": "eslint ."` in `apps/web/package.json` — the web workspace has
  no `tsc --noEmit` anywhere, so `pnpm typecheck` does not type-check.
- Both app tsconfigs set `strict: false`, so the type system catches
  considerably less than `tsconfig.base.json` implies.
- Neither CI workflow runs the Playwright suite, and neither runs `pnpm lint`.
  The end-to-end suite is a local gate only.
- Not examined: the contents of the two packages' spec files, the coverage
  numbers either suite produces, and the `apps/web/tests/reporters/dashboard-reporter.ts`
  protocol beyond the fact that `scripts/e2e-dashboard.mjs` consumes it.
