import { defineConfig } from 'tsup';

export default defineConfig((options) => ({
  entry: {
    index: 'src/index.ts',
  },
  format: ['cjs', 'esm'],
  // Types are emitted by `tsc --emitDeclarationOnly` (see the build script),
  // NOT by tsup. tsup's dts build sets `baseUrl: compilerOptions.baseUrl || "."`
  // unconditionally (tsup/dist/rollup.js), and TypeScript 6 makes `baseUrl` a
  // hard error (TS5101) — so using it would force an `ignoreDeprecations` hatch
  // back into the toolchain. tsc has no such problem, this package has a single
  // entry point, and dropping tsup's dts also removes the last thing here that
  // would block TypeScript 7 (7 deleted the JavaScript compiler API that dts
  // build loads).
  dts: false,
  splitting: false,
  sourcemap: true,
  // Clean only on a real build. In watch mode (`pnpm dev`) a clean deletes
  // dist/*.d.ts, which only come back once tsup finishes and the onSuccess
  // `tsc --emitDeclarationOnly` runs. The api and worker watchers start at the
  // same moment and compile against a package with no types, so every
  // @{{name}}/shared type collapses to never/unknown (7 false TS errors on each
  // dev start). `turbo dev` depends on ^build, so dist already exists.
  clean: !options.watch,
}));
