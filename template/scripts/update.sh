#!/bin/bash
# Update all dependencies in the monorepo
#
# DEFERRED MAJOR BUMPS — last reviewed: 2026-11-16
#
# Major bumps held back on purpose. Each entry says why and what has to happen
# before the hold can be lifted; re-test when the unblock condition is met.
#
# - @eslint/js  ^10.0.1
#     Why: lockstep with eslint
#     Unblock: same as eslint
#
# - @tanstack/react-table  ^9.3.1
#     Why: v9 reworks the table API; 22-26 files per app
#     Unblock: dedicated migration branch
#
# - conventional-changelog-conventionalcommits  10.4.1
#     Why: preset 10 broke release notes 2026-08-25; semantic-release 26 still
#          ships writer ^8
#     Unblock: semantic-release major whose writer compiles preset 10; dry-run
#          release
#
# - eslint  ^10.15.0
#     Why: plugin-react 7.37.5 / plugin-import 2.32.0 peers still cap eslint at
#          ^9 (re-checked 2026-11-16)
#     Unblock: eslint-plugin-react and eslint-plugin-import releases admitting eslint
#          10; runtime probe
#
# - semantic-release  26.0.1
#     Why: release toolchain kept out of sweeps; 26.0.1 still bundles
#          conventional-changelog-writer ^8 (2026-11-16)
#     Unblock: deliberate, separately tested release-pipeline upgrade with dry-run
#          release
#
# - typescript  ^7.0.2
#     Why: typescript 7 removed the JS compiler API; @typescript-eslint peers
#          <6.1.0, tsup dts cannot load it. 7.1 still beta (2026-11-16)
#     Unblock: TypeScript 7.1 stable
#
# EARLIER NOTES — kept for their history. Where one disagrees with the list
# above, the list above is current.
#
# Earlier review: 2026-05-13 (second sweep, {{name}})
#
# - eslint  ^9.39.2  (root + apps/api + apps/web + both submodules)
#     Why: @typescript-eslint v8 transitively loads utils@8.49.0 which
#          crashes on ESLint 10 (FlatESLint removed/relocated).
#     Unblock: wait for typescript-eslint to ship a release whose
#          runtime (not just peer ranges) supports ESLint 10, then
#          bump both in lockstep.
#
# - typescript is on ^6.0.3 — NO LONGER DEFERRED, and no ignoreDeprecations
#     hatch. baseUrl is gone (paths are ./-relative), alwaysStrict is
#     inherited from strict, and the base is module/moduleResolution
#     nodenext. apps/api stays CommonJS: nodenext models Node's
#     require(esm), so it consumes the ESM-only @nestjs v12 packages with
#     zero TS1479 — the `.js`-extensions-everywhere rewrite this entry used
#     to predict was never required. See DEPENDENCY_UPGRADE_GUIDE.md §3.2.
#     NOTE: TS 6 needs an explicit `rootDir` wherever `outDir` is set
#     (TS5011) or tsc silently emits dist/src/main.js and breaks
#     `node dist/main`.
#
# - typescript 7 IS deferred, on third parties rather than on this repo.
#     Why: typescript@7 removed the JS compiler API, so @typescript-eslint
#          (peer <6.1.0) and tsup's --dts cannot load it.
#     Unblock: TypeScript 7.1, which ships the stable programmatic API.
#
# - class-validator  ^0.14.3  (pnpm-workspace.yaml overrides + apps/api +
#                              packages/nestjs-neo4jsonapi)
#     Why: peer-fingerprint pin for @nestjs/common. Mixing
#          class-validator versions between the app and the submodule
#          spawns parallel @nestjs/common resolutions, breaking
#          NestJS DI at runtime with UnknownDependenciesException.
#     Unblock: bump class-validator everywhere (submodule
#          packages/nestjs-neo4jsonapi/package.json dependencies block
#          included) in the same change set.
#
# - react / react-dom  19.2.4  (overrides + apps/web + packages/nextjs-jsonapi)
#     Why: same dual-resolution hazard as class-validator, on the
#          frontend side. Forms hooks (react-hook-form) and JSX types
#          go incoherent when app and library see different React
#          versions.
#     Unblock: bump in lockstep with the nextjs-jsonapi submodule.
#
# - stripe  ^20.3.1  (packages/nestjs-neo4jsonapi/dependencies.stripe)
#     Why: stripe v22 removed the `StripeConstructor.X` namespace
#          types (PaymentMethod, PaymentIntent, Product, etc.) — the
#          stripe foundation services + fixtures use that pattern in
#          ~40 places. Build fails with TS2694.
#     Unblock: migrate those services to use `Stripe.X` namespace
#          imports (or the new resource type imports) in a dedicated
#          change set.
#
# - react-day-picker  ^9.13.0  (apps/web + packages/nextjs-jsonapi)
#     Why: v10 removed the `table` key from `ClassNames` (and likely
#          others); shadcnui/ui/calendar.tsx fails to type-check.
#     Unblock: migrate the calendar component to v10's ClassNames shape.
#
# - @vitejs/plugin-react  ^5.1.x  (apps/web + packages/nextjs-jsonapi)
#     Why: v6 requires vite ^8; the repo (next + transitives) resolves
#          vite to 7.3.1. Vitest fails at module resolution
#          (ERR_PACKAGE_PATH_NOT_EXPORTED for './internal').
#     Unblock: when vite goes to ^8 across the stack, bump
#          @vitejs/plugin-react to ^6 in lockstep.
#
# Sanity-check current latest before retry:
#   pnpm view eslint version
#   pnpm view typescript version
#   pnpm view @typescript-eslint/parser peerDependencies
#   pnpm view stripe version
#   pnpm view react-day-picker version
#   pnpm view @vitejs/plugin-react peerDependencies

ncu -u
pnpm install

cd apps/api
ncu -u
pnpm install

cd ../web
ncu -u
pnpm install

cd ../../packages/shared
ncu -u
pnpm install

cd ../nestjs-neo4jsonapi
ncu -u
pnpm install

cd ../nextjs-jsonapi
ncu -u
pnpm install

cd ../../
