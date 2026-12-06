/**
 * Unit tests for the e2e network check (scripts/e2e-net-check.mjs), which
 * fails a run whose api, worker or corpus reached a host outside loopback
 * other than E2E_ALLOWED_HOSTS.
 *
 *   node --test scripts/e2e.net.test.mjs
 *
 * No DNS lookup and no stack: the allowed addresses are given, the log is a
 * fixture in the format e2e.sh's network sampler writes.
 */
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

import {
  allowedByReverseDns,
  allowedDomains,
  foreignConnections,
  isLoopback,
  parseAllowed,
  remoteAddress,
  unreadableLines,
} from "./e2e-net-check.mjs";

const CHECK = path.join(path.dirname(fileURLToPath(import.meta.url)), "e2e-net-check.mjs");

const STRIPE = "54.187.216.72";
const FOREIGN = "162.159.135.232";

const HEADER = "1760000000 COMMAND   PID  USER   FD   TYPE             DEVICE SIZE/OFF NODE NAME";
const LOOPBACK_LINES = [
  "1760000000 node    41001 carlo   25u  IPv4 0x1a2b3c4d5e6f7081      0t0  TCP 127.0.0.1:50123->127.0.0.1:7687 (ESTABLISHED)",
  "1760000000 node    41001 carlo   26u  IPv6 0x1a2b3c4d5e6f7082      0t0  TCP [::1]:50124->[::1]:6379 (ESTABLISHED)",
  "1760000000 node    41002 carlo   27u  IPv4 0x1a2b3c4d5e6f7083      0t0  TCP 127.0.0.1:3980->127.0.0.1:50200 (ESTABLISHED)",
  "1760000020 node    41003 carlo   28u  IPv6 0x1a2b3c4d5e6f7084      0t0  TCP [::ffff:127.0.0.1]:50125->[::ffff:127.0.0.1]:9000 (ESTABLISHED)",
];
const STRIPE_LINE = `1760000040 node    41002 carlo   30u  IPv4 0x1a2b3c4d5e6f7085      0t0  TCP 192.168.1.20:50300->${STRIPE}:443 (ESTABLISHED)`;
const FOREIGN_LINE = `1760000060 node    41001 carlo   31u  IPv4 0x1a2b3c4d5e6f7086      0t0  TCP 192.168.1.20:50301->${FOREIGN}:443 (ESTABLISHED)`;

const ALLOWED_FILE = `api.stripe.com ${STRIPE}\napi.stripe.com 2600:1f14:e22:d401::1\n`;

test("remoteAddress reads the remote side of the lsof NAME column", () => {
  assert.equal(remoteAddress(LOOPBACK_LINES[0]), "127.0.0.1");
  assert.equal(remoteAddress(LOOPBACK_LINES[1]), "::1");
  assert.equal(remoteAddress(LOOPBACK_LINES[3]), "127.0.0.1");
  assert.equal(remoteAddress(STRIPE_LINE), STRIPE);
  assert.equal(remoteAddress(HEADER), null);
  assert.equal(remoteAddress(""), null);
});

test("isLoopback covers 127.0.0.0/8 and ::1 only", () => {
  assert.equal(isLoopback("127.0.0.1"), true);
  assert.equal(isLoopback("127.12.0.3"), true);
  assert.equal(isLoopback("::1"), true);
  assert.equal(isLoopback("[::1]"), true);
  assert.equal(isLoopback("::ffff:127.0.0.1"), true);
  assert.equal(isLoopback("192.168.1.20"), false);
  assert.equal(isLoopback("10.0.0.1"), false);
  assert.equal(isLoopback(FOREIGN), false);
});

test("parseAllowed reads the resolve output and skips unresolved hosts", () => {
  assert.deepEqual(parseAllowed(`${ALLOWED_FILE}hooks.example.test -\n`), [STRIPE, "2600:1f14:e22:d401::1"]);
});

test("loopback, one Stripe address and one foreign address: only the foreign one is reported", () => {
  const log = [HEADER, ...LOOPBACK_LINES, STRIPE_LINE, FOREIGN_LINE, FOREIGN_LINE].join("\n");
  const found = foreignConnections(log, parseAllowed(ALLOWED_FILE));
  assert.deepEqual(
    found.map((entry) => entry.address),
    [FOREIGN],
  );
  assert.ok(found[0].line.includes(`->${FOREIGN}:443`));
});

test("with the foreign line removed nothing is reported", () => {
  const log = [HEADER, ...LOOPBACK_LINES, STRIPE_LINE].join("\n");
  assert.deepEqual(foreignConnections(log, parseAllowed(ALLOWED_FILE)), []);
});

// The line a three-shard run once wrote for the api's Redis connection: the remote side cut short.
const CUT_LINE =
  "1794994655 node    79242 carlo   71u  IPv6 0x74324895e0546bf5      0t0  TCP [::1]:54667->[: (ESTABLISHED)";

test("a sample line cut short is unreadable, not a foreign connection", () => {
  const log = [HEADER, ...LOOPBACK_LINES, CUT_LINE].join("\n");
  assert.deepEqual(foreignConnections(log, parseAllowed(ALLOWED_FILE)), []);
  assert.deepEqual(unreadableLines(log), [CUT_LINE]);
  assert.deepEqual(unreadableLines([HEADER, ...LOOPBACK_LINES, STRIPE_LINE, FOREIGN_LINE].join("\n")), []);
});

test("a cut line next to a real foreign connection still fails on the foreign one", () => {
  const log = [HEADER, CUT_LINE, FOREIGN_LINE].join("\n");
  assert.deepEqual(
    foreignConnections(log, parseAllowed(ALLOWED_FILE)).map((entry) => entry.address),
    [FOREIGN],
  );
});

test("the check command exits 1 on a foreign address and 0 without one", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "e2e-net-"));
  try {
    const allowed = path.join(dir, "allowed-hosts");
    const dirty = path.join(dir, "net-1.log");
    const clean = path.join(dir, "net-2.log");
    fs.writeFileSync(allowed, ALLOWED_FILE);
    fs.writeFileSync(dirty, [HEADER, ...LOOPBACK_LINES, STRIPE_LINE, FOREIGN_LINE].join("\n"));
    fs.writeFileSync(clean, [HEADER, ...LOOPBACK_LINES, STRIPE_LINE].join("\n"));

    const failing = spawnSync(process.execPath, [CHECK, "check", allowed, dirty, clean], { encoding: "utf8" });
    assert.equal(failing.status, 1);
    assert.match(failing.stdout, new RegExp(`net-1\\.log: ${FOREIGN.replaceAll(".", "\\.")}`));
    assert.doesNotMatch(failing.stdout, /net-2\.log/);
    assert.doesNotMatch(failing.stdout, new RegExp(STRIPE.replaceAll(".", "\\.")));

    const passing = spawnSync(process.execPath, [CHECK, "check", allowed, clean], { encoding: "utf8" });
    assert.equal(passing.status, 0);
    assert.equal(passing.stdout, "");
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("allowedDomains keeps the parent domain of each allowed host", () => {
  assert.deepEqual(allowedDomains(["api.stripe.com", "files.stripe.com", "example.org"]), ["stripe.com", "example.org"]);
});

test("a rotated address is accepted when its reverse name is under an allowed domain", async () => {
  const reverse = async () => ["api-34-241-202-139.stripe.com"];
  assert.equal(await allowedByReverseDns("34.241.202.139", ["stripe.com"], reverse), true);
});

test("a reverse name outside the allowed domains is refused, and so is a lookalike suffix or a failed lookup", async () => {
  assert.equal(await allowedByReverseDns(FOREIGN, ["stripe.com"], async () => ["evilstripe.com"]), false);
  assert.equal(await allowedByReverseDns(FOREIGN, ["stripe.com"], async () => ["cdn.cloudflare.net"]), false);
  const failing = async () => {
    throw new Error("ENOTFOUND");
  };
  assert.equal(await allowedByReverseDns(FOREIGN, ["stripe.com"], failing), false);
});
