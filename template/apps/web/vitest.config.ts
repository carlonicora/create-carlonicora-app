import react from "@vitejs/plugin-react";
import path from "path";
import { defineConfig } from "vitest/config";
import { isolatedSpecs, LOCATION_STUB_PATTERN } from "./vitest.isolation";

// ---------------------------------------------------------------------------
// Speed: the suite runs in the vmForks pool. Every spec file gets a fresh
// node:vm context (its own module registry and its own jsdom globals), while
// each worker loads node_modules packages ONCE and shares them across files.
// The React/package graph (the @carlonicora/nextjs-jsonapi barrels, Base UI)
// is the bulk of the import cost, so files stay isolated without paying a
// cold per-file import. vm pools ignore `isolate`: the per-file VM context is
// the isolation.
//
// vmForks, not vmThreads: both measured the same (about 24 s for a 261-file
// suite), but a vmThreads worker is a worker_thread in the vitest process and
// one run died with a V8 garbage-collector segfault under heavy machine load
// (the pattern of vitest-dev/vitest#11291, never fixed). A vmForks worker is
// a child process, outside that failure mode.
//
// Three projects:
// - `fast` (vmForks): every spec not claimed by the other two.
// - `isolated` (vmForks): specs that call vi.mock / vi.doMock /
//   vi.resetModules / vi.stubGlobal or register into a global registry
//   (modelRegistry.register, ModuleRegistry.register, setBootstrapper). Under
//   vmForks they are as isolated as `fast`; the split keeps them apart if
//   the pool ever moves back to a shared registry.
// - `location-forks` (forks, isolate:true): specs that replace window.location
//   with Object.defineProperty. In a VM-hosted jsdom window `location` is
//   non-configurable and the call throws "Cannot redefine property:
//   location", so these run in a child process with a plain jsdom window.
//
// Both lists come from vitest.isolation.ts (ISOLATION_PATTERN and
// LOCATION_STUB_PATTERN), computed when this config loads. A location spec is
// excluded from `fast` and `isolated` and runs only in `location-forks`. The
// vi.mock calls in vitest.setup.ts are identical for every file, so they do
// not count. The shuffle guard (sequence.shuffle) makes an order dependency
// fail loudly.
//
// vmForks caveats (Vitest docs, "vmThreads" / "vmForks"):
// - Externalized packages are loaded in the worker's realm, not the VM
//   context, so `instanceof` across that boundary (a native Error or Array
//   built by an externalized package checked against the context's global)
//   can be false. Inlining the package (server.deps.inline) moves it into the
//   context.
// - Modules cached in VM contexts are reclaimed late, so memory grows across
//   files; a worker is recycled once it passes `vmMemoryLimit` (default: 1 /
//   CPU cores of system memory). Lower it if a run grows memory unbounded.
// ---------------------------------------------------------------------------
const ISOLATED_SPECS = isolatedSpecs({ cwd: __dirname, roots: ["src", "__tests__"], suffix: /\.spec\.tsx?$/ });
const LOCATION_STUB_SPECS = isolatedSpecs({
  cwd: __dirname,
  roots: ["src", "__tests__"],
  suffix: /\.spec\.tsx?$/,
  pattern: LOCATION_STUB_PATTERN,
});

// Settings shared by every project (plugins, css and resolve alias are
// inherited from the root config via `extends: true`).
const sharedTest = {
  globals: true,
  environment: "jsdom" as const,
  setupFiles: ["./vitest.setup.ts"],
  silent: true,
  onConsoleLog: () => false,
  pool: "vmForks" as const,
  // Reset spy/env/global state between tests so nothing bleeds from one test
  // into the next.
  restoreMocks: true,
  unstubEnvs: true,
  unstubGlobals: true,
  // Randomise file order so any future cross-file leak fails loudly instead of
  // hiding behind a lucky ordering.
  sequence: { shuffle: true },
  server: {
    deps: {
      // Inline workspace packages so CI doesn't use pre-bundled npm versions
      inline: [/@carlonicora\/nextjs-jsonapi/],
    },
  },
};

export default defineConfig({
  plugins: [react()],
  css: {
    // Disable PostCSS processing in tests to avoid plugin resolution issues
    postcss: {},
  },
  test: {
    // default output unchanged; the slow-test list is appended (report only).
    reporters: ["default", "./vitest.slow-tests.reporter.ts"],
    coverage: {
      provider: "v8",
      reporter: ["text", "json", "html"],
      include: ["src/**/*.{ts,tsx}"],
      exclude: ["src/**/*.spec.{ts,tsx}", "src/**/*.d.ts", "src/**/index.ts"],
    },
    projects: [
      {
        extends: true,
        test: {
          ...sharedTest,
          name: "fast",
          include: ["src/**/*.spec.{ts,tsx}", "__tests__/**/*.spec.{ts,tsx}"],
          exclude: ["node_modules", ".next", "tests/**/*", ...ISOLATED_SPECS, ...LOCATION_STUB_SPECS],
        },
      },
      {
        extends: true,
        test: {
          ...sharedTest,
          name: "isolated",
          include: ISOLATED_SPECS,
          exclude: ["node_modules", ".next", "tests/**/*", ...LOCATION_STUB_SPECS],
        },
      },
      // Only when a location spec exists; otherwise this would be an empty forks
      // pool started for nothing.
      ...(LOCATION_STUB_SPECS.length === 0
        ? []
        : [
            {
              extends: true,
              test: {
                ...sharedTest,
                name: "location-forks",
                pool: "forks" as const,
                isolate: true,
                include: LOCATION_STUB_SPECS,
                exclude: ["node_modules", ".next", "tests/**/*"],
              },
            },
          ]),
    ],
  },
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
    },
  },
});
