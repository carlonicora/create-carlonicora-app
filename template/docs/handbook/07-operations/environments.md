---
title: Environments
section: 07-operations
---

{{display}} has three environments. Two of them run on a developer's machine at
the same time and must not touch each other, which is why almost every value
below differs between them.

| | Local | End-to-end | Production |
|---|---|---|---|
| api port | 4050 (`API_PORT`) | `E2E_PORT_BASE` + 10k for shard k: 4810, 4820, 4830 by default | `API_PORT`, platform-set |
| web port | 4051 (`PORT`) | base + 10k + 1: 4811, 4821, 4831 | `PORT`, platform-set |
| worker health port | not opened | base + 10k + 2 reserved, not opened | not opened |
| Neo4j database | `{{name}}` (`NEO4J_DATABASE`) | `{{name}}test`, `{{name}}test2`, `{{name}}test3`, dropped and recreated every run | per deployment |
| Redis queue prefix | `{{name}}` (`REDIS_QUEUE`) | `{{name}}e2e`, `{{name}}e2e2`, `{{name}}e2e3` | per deployment |
| Web build | `next dev`, Turbopack, **.next** | `next build` + `next start` per shard, **.next-e2e**, **.next-e2e-s2**, **.next-e2e-s3** | `next build` inside the image |
| api runtime | `nest start --watch` from source | `node dist-e2e/main.js`, built once per run | `node dist/main` |
| Rate limiting | on (`RATE_LIMIT_ENABLED=true`) | **off**, forced by the runner | on |
| Cookie `secure` flag | false | true under `next start`, which is why the suite plants cookies directly | true |

The cookie column is the one surprise. `setAuthCookies` in
`packages/nextjs-jsonapi/src/features/auth/utils/AuthCookies.ts` derives `secure`
from `ENV.IS_PRODUCTION`, which is `process.env.NODE_ENV === "production"` and
nothing else. There is no override. Under the e2e stack's production build over
plain HTTP the browser would drop any cookie the app writes, so the suite mints
the session through the api and writes the cookies into Playwright's own jar
instead.

## Local

### Environment file

Copy `.env.example` to .env at the repository root. Nothing reads `.env.example`
itself — it is the documented inventory. `apps/api/src/load-env.ts` loads the
root .env as the first import of the api process, and every Next.js script in
`apps/web/package.json` runs through `dotenv -e ../../.env`.

### Hosts

`.env.example` uses named hosts rather than `localhost`, so two entries are
needed in the system hosts file, both pointing at `127.0.0.1`:

- `{{name}}.test` — the web app
- `api.{{name}}.test` — the api

They are not cosmetic. `CORS_ORIGINS` allows exactly `http://{{name}}.test:4051`,
`WEBAUTHN_ORIGIN` must match the frontend URL exactly, and
`PUBLIC_HOSTNAME` feeds the `extra_hosts` mapping in the two web compose files.

Neo4j, Redis and an S3-compatible store must already be running. This repository
does not start them.

### `pnpm dev`

`pnpm dev` runs `scripts/dev.sh`, which is a guarded launcher around
`turbo run dev dev:worker` — the api, the worker and the web app together.

The guard exists because `next dev` writes route manifests into **.next**. If a
previous session died mid-write — a hard-closed terminal, a `SIGKILL`, a crash —
the directory is left inconsistent and Next serves random 404s for pages that
exist on disk. The script handles that with a lock file, plus a second check for
a different failure with the same symptom:

1. If **apps/web/.next-dev.lock** exists, the previous run did not exit cleanly.
   Clear **apps/web/.next**.
2. Otherwise, if **apps/web/.next/required-server-files.json** exists,
   `next build` has written a *production* build into the directory `next dev`
   shares. `next dev` over that 404s every route, and this case leaves no lock.
   Clear **apps/web/.next**.
3. Create the lock, register a trap that removes it on `EXIT`, `INT` and `TERM`,
   then start turbo.

It never touches **.turbo** or `node_modules` caches, so it cannot trigger the
cold rebuild that a blanket `rm -rf` used to cause.

The second check is the reason the repository's standing rule is: **never run
`pnpm build` while a dev server is running.** `scripts/dev.sh` turns that
mistake into a one-time automatic reset rather than an afternoon of confusion.

### `pnpm dev:reset`

`scripts/dev-reset.sh` is the targeted recovery when a dev stack is wedged:

1. `npx turbo daemon stop` — clears wedged daemon state.
2. Kill stale node processes **rooted in this checkout**. For every `node` PID it
   reads that process's working directory with
   `lsof -a -p <pid> -d cwd -Fn` and kills it only when the directory is under
   this repository's root. Directories under **.claude/worktrees/** are explicitly
   skipped, so a reset run from the main checkout does not kill a worktree's dev
   server even though the worktree lives inside the main root.
3. Remove **apps/web/.next** and the dev lock.
4. `exec pnpm dev`.

The cwd test is the whole point. Several projects on one machine run the same
command lines, so a name-pattern kill cannot tell them apart and would destroy
unrelated work.

## End-to-end

The e2e stacks are deliberately disjoint from the dev stack and from each other
— different ports, a different Neo4j database, a different Redis queue prefix, a
different Next.js build directory per shard. They all run at once.

### Configuration

`scripts/e2e.sh` reads its inputs from the environment, else from the root .env,
else uses the defaults below. There is no separate e2e environment file:
`.env.e2e.example` lists the inputs, commented, and nothing reads it. To change
one, copy its line into the root .env.

Everything `scripts/e2e.sh` reads:

| Variable | Default | Meaning |
|---|---|---|
| `E2E_PORT_BASE` | 4800 | Shard k uses the 10-port block base + 10k: api +0, web +1, worker health +2 (freed on start and teardown, never listened on). The dashboard is on base + 94. Every app on one machine needs its own base. |
| `E2E_DB_PREFIX` | `{{name}}test` | Shard 1's database; shard k appends k. Dropped and recreated empty every run. The runner refuses a prefix equal to `NEO4J_DATABASE`. |
| `E2E_QUEUE_PREFIX` | `{{name}}e2e` | Shard 1's BullMQ key prefix; shard k appends k. Must differ from `REDIS_QUEUE`. |
| `E2E_SHARDS` | 3 | Stacks for a full run. A scoped run (any argument) starts one, unless the environment sets this. |
| `E2E_ALLOWED_HOSTS` | `api.stripe.com` | Hosts the api and worker may reach outside loopback, resolved once at start. Any other remote address fails the run. |
| `PUBLIC_HOSTNAME` | from the root .env | The web host; the api host is `api.` plus it. |
| `NEO4J_URI`, `NEO4J_USER`, `NEO4J_PASSWORD` | from the root .env | Connection details are not duplicated — the suite talks to the same server the app does. |
| `E2E_ADMIN_EMAIL`, `E2E_ADMIN_PASSWORD` | the seeded administrator | Read by the Playwright `setup` project. Change only if you changed migration `20250901_004`. |

The queue prefix carries the sharpest warning in the file, and
`scripts/e2e.sh` repeats it. Redis is one shared instance. With a shared prefix
two stacks' workers consume the *same* queues, so a job enqueued by one stack is
executed by the other against the other stack's database. The failure is
intermittent and looks exactly like a bug in the code under test, because an
endpoint that only enqueues returns 2xx immediately.

### What the runner sets itself

These are exported by `scripts/e2e.sh` into each shard's children. Setting them
in the root .env has no effect on the stacks it starts.

| Variable | Value | Why |
|---|---|---|
| `NEO4J_DATABASE` | the shard's database | api and worker. |
| `REDIS_QUEUE` | the shard's queue prefix | api and worker. |
| `API_PORT`, `PORT` | the shard's ports | api and web respectively. |
| `API_URL`, `API_INTERNAL_URL`, `NEXT_PUBLIC_API_URL` | `http://api.<host>:<api port>/` | |
| `APP_URL`, `NEXT_PUBLIC_ADDRESS` | `http://<host>:<web port>` | |
| `CORS_ORIGINS` | the web host **and** `http://localhost:<web port>` | `navigator.serviceWorker` exists only in a secure context, and a custom hosts-file name over plain HTTP is not one, so PWA tests load through `localhost` and their client-side calls need that origin allowed. |
| `RATE_LIMIT_ENABLED` | `false` | The login route hard-codes a per-IP `@Throttle` that the env-configured global throttlers cannot raise. A suite that logs in repeatedly from `127.0.0.1` otherwise collects 429s. No spec asserts throttling. |
| `E2E_BUILD` | `true` | `createNextConfig`, which `apps/web/next.config.js` calls, then sets `distDir` to **.next-e2e**, so the e2e build never clobbers the dev server's build. Set for the build *and* for `start`. |
| `E2E_DIST_DIR` | `.next-e2e-s<k>` for shard k > 1 | `next.config.js` applies it on top of `E2E_BUILD`, so each shard has its own build. |
| `E2E_INSECURE_COOKIES` | `true` | Exported for apps that add the lever. The shipped library does not read it. |
| `API_WORKER_HEALTH_PORT` | the shard's worker health port | Passed to the worker; unused until an app opts in. |
| `E2E_API_PORT`, `E2E_WEB_PORT`, `E2E_WORKER_HEALTH_PORT`, `E2E_PUBLIC_HOSTNAME`, `E2E_NEO4J_DATABASE` | the shard's values | Handed to that shard's Playwright process, which reads them in `apps/web/tests/e2e.env.ts`. |

### The run, step by step

`pnpm test:e2e` runs `scripts/e2e.sh`. Any arguments are forwarded verbatim to
`playwright test` and make the run use one stack.

1. **Read the inputs** and work out every shard's ports, database, queue prefix,
   build directory and Playwright working directory.
2. **Register the teardown trap** on `EXIT`. It kills every PID the script
   captured, each with its whole descendant tree, then frees every shard's ports.
3. **Free the ports** — before boot, not only after, in case a previous run was
   killed hard. Only processes *listening* on those ports are touched
   (`lsof -tiTCP:<port> -sTCP:LISTEN`), and only when `ours()` says they belong
   to this checkout: the command line names the repo, or the working directory
   is inside it, and neither is under **.claude/worktrees/**. A listener that is
   not ours is never killed: the run stops and names its pid. The script states
   the rule outright: never kill by process name; every project on this machine
   runs `node`.
4. **Resolve the allowed hosts** once, into `.e2e/allowed-hosts`.
5. **Build the workspace packages** with
   `pnpm turbo run build --filter=...^{{name}}-api --filter=...^{{name}}-web`.
   The `...^app` form means "everything the app depends on, but not the app
   itself", so it adapts to whatever packages the project has. The two apps are
   deliberately excluded: their e2e builds write their own directories and need
   the e2e environment exported into them, which turbo's strict env mode would
   filter out. Turbo caches this, so it is a no-op after the first run.
6. **Recreate the databases** — `apps/web/tests/scripts/e2e-db.mjs recreate`
   runs `DROP DATABASE ... IF EXISTS`, polls until the database is gone, then
   `CREATE DATABASE`, leaving it empty. Once per shard.
7. **Build the api and the web app**, in parallel: the api once with
   `nest build -p tsconfig.e2e.json` into the api's `dist-e2e` directory, the web app once
   per shard for production, with that shard's environment exported ahead of
   the build because `NEXT_PUBLIC_*` values are inlined then. The web app's
   `dotenv -e ../../.env` does not override already-set variables, so the e2e
   values win. A production build is used rather than `next dev` because under
   dev every route cold-compiles on first hit — 15 to 110 seconds each, pushing
   the suite past 45 minutes and flaking on compile timeouts.
8. **Start each worker alone**, from `.e2e/api-cwd` (its `dist` links to the
   e2e build, because the migrator reads `<cwd>/dist/neo4j.migrations`). Boot
   order matters. The worker owns the migrator, and both api and worker create
   fulltext indexes and constraints in `onModuleInit` with a check-then-create
   pattern. Booting them together against a fresh database means both see no
   index, both issue the create, and one crashes with "An equivalent index
   already exists" — intermittently. The network sampler starts here.
9. **Wait for the migrations.** `e2e-db.mjs check` counts `:Migration` nodes
   against the number of migration files on disk and is polled up to 90 times
   at 2s intervals, per shard. This is the worker's real readiness signal;
   nothing polls the worker health port.
10. **Start each api** with the shard's database, queue prefix, ports, URLs,
    `CORS_ORIGINS` and `RATE_LIMIT_ENABLED=false`.
11. **Start each web app** with `next start` and the same environment as its
    build, once the web builds are done.
12. **Wait for every HTTP endpoint** with `curl --retry 120 --retry-delay 2
    --retry-connrefused`.
13. **Run Playwright**, one process per shard with `--shard=k/n`, each writing a
    blob report; then merge them into the web app's `playwright-report` directory. Each shard
    prints its exit code and time, and the run prints the peak memory per shard.
    The `setup` project is a declared dependency of every other project, so
    every shard seeds and logs in.
14. **Check the network.** Every 2s the sampler recorded each api and worker
    process tree's established TCP connections into `.e2e/net-<k>.log`. Any
    remote address outside loopback that is not one of the allowed addresses
    fails the run, even when every test passed.
15. **Tear down** via the trap, including on Ctrl+C.

`apps/web/tests/README.md` is the suite's own documentation; `pnpm e2e:dash`
serves a live view of a run on `http://127.0.0.1:4894` (`E2E_PORT_BASE + 94`).

## Production

There is no `.env` file in production. Variables arrive from the platform:
`docker-compose.yml` declares them inline and shares an anchored block between
api and worker, while `docker-compose.api.yml`, `docker-compose.worker.yml` and
`docker-compose.web.yml` each read an env file the platform writes. The Docker
page covers the compose files and the build; the deployment page covers which
variables must exist before the first boot.

Three differences from local are worth stating explicitly:

- `NODE_ENV=production` is set in the two production image stages, which is what
  makes auth cookies `Secure`.
- The api and the worker are separate deployment units of the same image, so
  they must receive identical `NEO4J_*` and `REDIS_*` values. The compose anchor
  enforces that; a PaaS does not.
- Neo4j, Redis and object storage are external in every environment, including
  production. No compose file defines them.

## Where to look

| File | What it gives you |
|---|---|
| `.env.example` | Every variable, grouped, with the service that reads it. |
| `.env.e2e.example` | Every input the e2e runner reads, with its default. |
| `scripts/dev.sh` | The dev launcher, the lock and the production-build detection. |
| `scripts/dev-reset.sh` | The scoped orphan kill and the targeted clean. |
| `scripts/e2e.sh` | The whole e2e runtime, with the reasoning inline. |
| `apps/web/tests/scripts/e2e-db.mjs` | `recreate` and `check` for a shard's test database. |
| `scripts/e2e-net-check.mjs` | The allowed-hosts resolution and the network check. |
| `apps/web/tests/README.md` | The suite's own guide. |
| `apps/web/next.config.js` | The app's options to `createNextConfig`, which owns the `E2E_BUILD` `distDir` switch and the CSP headers. |
| `apps/api/src/load-env.ts` | Why the root env file is loaded as an import. |
| `turbo.json` | `globalDependencies` includes the root env file. |

## Gaps and drift

- `E2E_INSECURE_COOKIES` is exported by `scripts/e2e.sh` but nothing reads it.
  The library derives `secure` from `NODE_ENV` alone. The script documents this
  honestly and keeps the export so that an app which adds the lever works
  without editing the runner.
- Each shard's worker health port is freed on start and teardown but never
  listened on, because `apps/api/src/main.ts` does not pass
  `worker.healthCheckPort` to `bootstrap()`.
- The three environments share one Redis instance and one Neo4j server by
  default. Only the prefix and the database name keep them apart. The runner
  refuses an `E2E_DB_PREFIX` equal to `NEO4J_DATABASE`; nothing checks that
  `E2E_QUEUE_PREFIX` differs from `REDIS_QUEUE`.
- Not examined: any real hosting platform's variable injection, secret store or
  reverse-proxy configuration.
