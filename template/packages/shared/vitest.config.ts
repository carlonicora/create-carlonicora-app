import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    globals: true,
    environment: "node",
    include: ["src/**/*.spec.ts", "scripts/**/*.spec.ts"],
    silent: true,
    // default output unchanged; the slow-test list is appended (report only).
    reporters: ["default", "./vitest.slow-tests.reporter.ts"],
    onConsoleLog: () => false,
  },
});
