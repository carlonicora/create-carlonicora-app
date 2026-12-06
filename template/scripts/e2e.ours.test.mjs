/**
 * Dry-run test of `ours()` in scripts/e2e.sh, the check that decides whether a
 * port's listener belongs to this checkout (and so may be freed).
 *
 *   node --test scripts/e2e.ours.test.mjs
 *
 * The function is extracted straight out of e2e.sh, with ROOT pointed at a temp
 * tree that stands in for the repo. The test only starts `sleep`/`node`
 * processes with known working directories and arguments, records their pids
 * and kills exactly those pids at the end. Nothing is created under the real
 * repo's .claude/worktrees/.
 */
import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { after, before, test } from "node:test";
import { fileURLToPath } from "node:url";

const SCRIPT = path.join(path.resolve(path.dirname(fileURLToPath(import.meta.url))), "e2e.sh");

let tmp;
let root;
const spawned = [];

function start(command, args, cwd) {
  const child = spawn(command, args, { cwd, stdio: "ignore" });
  spawned.push(child.pid);
  return child.pid;
}

/** Runs e2e.sh's own ours() against `pid` with ROOT = the fake repo. */
function ours(pid) {
  try {
    // eval, not `source <(...)`: macOS ships bash 3.2, whose `source` reads
    // nothing from a process substitution, so the function would never exist.
    execFileSync("bash", ["-c", `eval "$(sed -n '/^ours()/,/^}/p' "${SCRIPT}")"; ours ${pid}`], {
      env: { ...process.env, ROOT: root },
      stdio: "ignore",
    });
    return true;
  } catch {
    return false;
  }
}

/** lsof reads the cwd asynchronously after spawn; wait until it reports it. */
function waitForCwd(pid, dir) {
  for (let i = 0; i < 50; i++) {
    try {
      const out = execFileSync("lsof", ["-a", "-p", String(pid), "-d", "cwd", "-Fn"], { encoding: "utf8" });
      if (out.includes(`n${dir}`)) return;
    } catch {
      /* not visible yet */
    }
    execFileSync("sleep", ["0.1"]);
  }
  throw new Error(`pid ${pid} never showed cwd ${dir}`);
}

before(() => {
  // realpath: lsof reports physical paths (/private/var/..., not /var/...).
  tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "e2e-ours-")));
  root = path.join(tmp, "repo");
  for (const dir of ["apps/web", ".claude/worktrees/x/apps/api"]) {
    fs.mkdirSync(path.join(root, dir), { recursive: true });
  }
  fs.mkdirSync(path.join(tmp, "another-repo"), { recursive: true });
});

after(() => {
  for (const pid of spawned) {
    try {
      process.kill(pid, "SIGKILL");
    } catch {
      /* already gone */
    }
  }
  fs.rmSync(tmp, { recursive: true, force: true });
});

test("a process whose cwd is a worktree under ROOT/.claude/worktrees is NOT ours", () => {
  const dir = path.join(root, ".claude/worktrees/x");
  const pid = start("sleep", ["60"], dir);
  waitForCwd(pid, dir);
  assert.equal(ours(pid), false);
});

test("a process whose cwd is ROOT/apps/web is ours", () => {
  const dir = path.join(root, "apps/web");
  const pid = start("sleep", ["60"], dir);
  waitForCwd(pid, dir);
  assert.equal(ours(pid), true);
});

test("a process whose cwd is in another repo is not ours", () => {
  const dir = path.join(tmp, "another-repo");
  const pid = start("sleep", ["60"], dir);
  waitForCwd(pid, dir);
  assert.equal(ours(pid), false);
});

test("a process whose command line names ROOT is ours, wherever its cwd is", () => {
  const dir = path.join(tmp, "another-repo");
  const pid = start("node", ["-e", "setInterval(() => {}, 1000)", path.join(root, "apps/api/dist-e2e/main.js")], dir);
  waitForCwd(pid, dir);
  assert.equal(ours(pid), true);
});

test("a process whose command line names only a worktree is not ours", () => {
  const dir = path.join(tmp, "another-repo");
  const script = path.join(root, ".claude/worktrees/x/apps/api/dist-e2e/main.js");
  const pid = start("node", ["-e", "setInterval(() => {}, 1000)", script], dir);
  waitForCwd(pid, dir);
  assert.equal(ours(pid), false);
});

test("a sibling checkout whose path starts with ROOT's (ROOT-other) is not ours", () => {
  const dir = path.join(tmp, "another-repo");
  const script = path.join(`${root}-other`, "apps/api/dist-e2e/main.js");
  const pid = start("node", ["-e", "setInterval(() => {}, 1000)", script], dir);
  waitForCwd(pid, dir);
  assert.equal(ours(pid), false);
});
