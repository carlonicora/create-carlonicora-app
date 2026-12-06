#!/usr/bin/env node
// Offline mode: the device worker loads SQLite at run time from /offline-sqlite/ (never bundled,
// see OfflineConfig.sqliteModuleUrl in @carlonicora/nextjs-jsonapi). This copies the files the
// library ships in dist/offline/sqlite/ into public/offline-sqlite/ before every dev or build run,
// so the served SQLite is always the version the library pins. public/offline-sqlite/ is gitignored.
import { copyFile, mkdir, readdir } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const appDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const source = path.join(appDir, "node_modules", "@carlonicora", "nextjs-jsonapi", "dist", "offline", "sqlite");
const target = path.join(appDir, "public", "offline-sqlite");

const files = await readdir(source).catch(() => {
  throw new Error(`No SQLite files at ${source}: build @carlonicora/nextjs-jsonapi first.`);
});
// No delete first: parallel e2e shards build at the same time, and overwriting is safe.
await mkdir(target, { recursive: true });
for (const file of files) await copyFile(path.join(source, file), path.join(target, file));
console.log(`Copied ${files.length} offline SQLite files to public/offline-sqlite/`);
