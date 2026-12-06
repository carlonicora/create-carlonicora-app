import { defineConfig } from "vitest/config";
import swc from "unplugin-swc";
import path from "path";
import { isolatedSpecs } from "./vitest.isolation";

// ---------------------------------------------------------------------------
// Speed: the suite runs isolate:false so each worker imports the NestJS DI
// graph ONCE and reuses it across files, instead of paying a cold per-file
// import.
//
// Safety: with a shared module registry, any spec that calls `vi.mock()`
// replaces that module for every OTHER file in the worker, and a later file
// importing the real module silently gets the mock. So every spec that swaps
// the registry or a global runs in a separate `isolated` project
// (isolate:true, fresh registry per file). The rule and the scan live in
// vitest.isolation.ts; the list is computed when this config loads. The
// vi.mock in vitest.setup.ts is identical for every file, so it does not count.
// The shuffle guard (sequence.shuffle) makes a missed leak fail loudly.
// ---------------------------------------------------------------------------
const ISOLATED_SPECS = isolatedSpecs({ cwd: __dirname, roots: ["src", "scripts"], suffix: /\.spec\.tsx?$/ });

// Settings shared by both projects (swc plugin + resolve alias are inherited
// from the root config via `extends: true`).
const sharedTest = {
  globals: true,
  environment: "node" as const,
  root: ".",
  setupFiles: ["./vitest.setup.ts"],
  testTimeout: 30000,
  pool: "forks" as const,
  silent: true,
  onConsoleLog: () => false,
  // Reset spy/env/global state between tests so nothing bleeds across files
  // in a shared (isolate:false) worker.
  restoreMocks: true,
  // restoreMocks alone leaves mockResolvedValueOnce queues and implementations in
  // place. With sequence.shuffle on, an unconsumed Once leaks into whichever test
  // runs next. mockReset clears both before every test.
  mockReset: true,
  unstubEnvs: true,
  unstubGlobals: true,
  // Randomise file order so any future cross-file leak fails loudly instead of
  // hiding behind a lucky ordering.
  sequence: { shuffle: true },
};

export default defineConfig({
  plugins: [
    swc.vite({
      jsc: {
        parser: {
          syntax: "typescript",
          decorators: true,
        },
        transform: {
          legacyDecorator: true,
          decoratorMetadata: true,
        },
      },
    }),
  ],
  // Vitest 4 replaced esbuild with Oxc as the built-in transformer, so
  // unplugin-swc's `esbuild: false` is now inert and Oxc would transform TS
  // instead — emitting a `design:paramtypes` array of `undefined`s and breaking
  // every DI token resolved through reflection. SWC must own the transform for
  // `decoratorMetadata` above to have any effect.
  oxc: false,
  test: {
    // default output unchanged; the slow-test list is appended (report only).
    reporters: ["default", "./vitest.slow-tests.reporter.ts"],
    coverage: {
      provider: "v8",
      reporter: ["text", "json", "html"],
      include: ["src/**/*.ts"],
      exclude: ["src/**/*.spec.ts", "src/**/*.d.ts", "src/**/index.ts", "src/main.ts"],
    },
    projects: [
      {
        extends: true,
        test: {
          ...sharedTest,
          name: "fast",
          isolate: false,
          include: ["src/**/*.spec.ts", "scripts/**/*.spec.ts"],
          exclude: ["node_modules", "dist", "test/**/*", ...ISOLATED_SPECS],
        },
      },
      {
        extends: true,
        test: {
          ...sharedTest,
          name: "isolated",
          isolate: true,
          include: ISOLATED_SPECS,
          exclude: ["node_modules", "dist", "test/**/*"],
        },
      },
    ],
  },
  resolve: {
    alias: {
      src: path.resolve(__dirname, "./src"),
    },
  },
});
