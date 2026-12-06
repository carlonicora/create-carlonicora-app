#!/usr/bin/env node
/**
 * Network check for scripts/e2e.sh: proves no e2e stack reached a third party
 * other than the allowed hosts (E2E_ALLOWED_HOSTS, default api.stripe.com).
 *
 *   node scripts/e2e-net-check.mjs resolve <host>...      > allowed-hosts
 *       resolves every host ONCE (all A and AAAA records) and prints
 *       "<host> <address>" lines; a host that does not resolve prints
 *       "<host> -" so the log still names it
 *   node scripts/e2e-net-check.mjs check <allowed-hosts> <net-1.log>...
 *       prints every remote address outside loopback that is not an allowed
 *       address, with the first lsof line that showed it; exits 1 if any.
 *       An address missing from the list resolved at start (a provider such as
 *       Stripe rotates its DNS during a run) still passes when its reverse DNS
 *       name sits under an allowed host's parent domain (api.stripe.com allows
 *       *.stripe.com). Reverse only: Stripe's reverse names (e.g.
 *       api-34-241-202-139.stripe.com) have no forward record. The check guards
 *       against an accidental third-party call, not a hostile network
 *
 * A net-<k>.log line is "<epoch> <lsof line>", the lsof line coming from
 * `lsof -nP -iTCP -sTCP:ESTABLISHED -a -p <pids>` (its NAME column is
 * "<local>-><remote>"). Header lines and lines without "->" are ignored. A line
 * whose remote side is not an IP address (a sample line cut short, e.g.
 * "[::1]:54667->[:" seen once in a three-shard run) is printed as unreadable
 * and does not fail the check: the sampler runs every 2 seconds, so a real
 * connection also shows in lines that read.
 *
 * The pure functions are exported for scripts/e2e.net.test.mjs.
 */
import dns from "node:dns/promises";
import fs from "node:fs";
import net from "node:net";
import path from "node:path";
import { fileURLToPath } from "node:url";

/** Normalises an address for comparison: lower case, no brackets, IPv4-mapped IPv6 unwrapped. */
export function normaliseAddress(address) {
  let a = String(address).trim().toLowerCase();
  if (a.startsWith("[") && a.endsWith("]")) a = a.slice(1, -1);
  const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/.exec(a);
  return mapped ? mapped[1] : a;
}

/** 127.0.0.0/8 and ::1. */
export function isLoopback(address) {
  const a = normaliseAddress(address);
  if (net.isIPv4(a)) return a.startsWith("127.");
  if (net.isIPv6(a)) return a === "::1";
  return false;
}

/**
 * The remote address of one lsof line, or null when the line carries no
 * connection. "TCP 127.0.0.1:50123->127.0.0.1:7687 (ESTABLISHED)" gives
 * "127.0.0.1"; "TCP [::1]:5012->[::1]:6379" gives "::1".
 */
export function remoteAddress(line) {
  const name = String(line)
    .split(/\s+/)
    .find((token) => token.includes("->"));
  if (!name) return null;
  const remote = name.slice(name.indexOf("->") + 2);
  const bracketed = /^\[([^\]]+)\]:\d+$/.exec(remote);
  if (bracketed) return normaliseAddress(bracketed[1]);
  const colon = remote.lastIndexOf(":");
  return normaliseAddress(colon > 0 ? remote.slice(0, colon) : remote);
}

/** True when `remoteAddress` read an IP address, false for a line cut short. */
export function isReadableAddress(address) {
  return net.isIP(normaliseAddress(address)) !== 0;
}

/** The connection lines (with "->") whose remote side is not an IP address. */
export function unreadableLines(logText) {
  return String(logText)
    .split("\n")
    .filter((line) => {
      const remote = remoteAddress(line);
      return remote !== null && !isReadableAddress(remote);
    })
    .map((line) => line.trim());
}

/**
 * Every remote address in `logText` outside loopback and not in `allowed`,
 * once each, with the first line that showed it.
 */
export function foreignConnections(logText, allowed) {
  const allowedSet = new Set([...allowed].map(normaliseAddress));
  const found = new Map();
  for (const line of String(logText).split("\n")) {
    const remote = remoteAddress(line);
    if (!remote || !isReadableAddress(remote) || isLoopback(remote) || allowedSet.has(remote) || found.has(remote))
      continue;
    found.set(remote, line.trim());
  }
  return [...found].map(([address, line]) => ({ address, line }));
}

/** Parses the "<host> <address>" lines `resolve` prints into the allowed addresses. */
export function parseAllowed(text) {
  const addresses = [];
  for (const line of String(text).split("\n")) {
    const [, address] = line.trim().split(/\s+/);
    if (address && address !== "-") addresses.push(normaliseAddress(address));
  }
  return addresses;
}

/** The parent domain of each allowed host: "api.stripe.com" gives "stripe.com"; a two-label host stays itself. */
export function allowedDomains(hosts) {
  const domains = [];
  for (const host of hosts) {
    const labels = String(host).trim().toLowerCase().replace(/\.$/, "").split(".").filter(Boolean);
    if (labels.length < 2) continue;
    const domain = (labels.length > 2 ? labels.slice(1) : labels).join(".");
    if (!domains.includes(domain)) domains.push(domain);
  }
  return domains;
}

/** Parses the "<host> <address>" lines `resolve` prints into the allowed host names. */
export function parseAllowedHosts(text) {
  const hosts = [];
  for (const line of String(text).split("\n")) {
    const [host] = line.trim().split(/\s+/);
    if (host && !hosts.includes(host)) hosts.push(host);
  }
  return hosts;
}

/**
 * True when a reverse DNS name of `address` is an allowed domain or a
 * subdomain of one ("evilstripe.com" is not under "stripe.com"). A failed
 * lookup answers false.
 */
export async function allowedByReverseDns(address, domains, reverse = dns.reverse) {
  let names = [];
  try {
    names = await reverse(normaliseAddress(address));
  } catch {
    return false;
  }
  return names.some((raw) => {
    const name = String(raw).toLowerCase().replace(/\.$/, "");
    return domains.some((domain) => name === domain || name.endsWith(`.${domain}`));
  });
}

async function resolve(hosts) {
  for (const host of hosts) {
    let records = [];
    try {
      records = await dns.lookup(host, { all: true });
    } catch {
      records = [];
    }
    if (records.length === 0) console.log(`${host} -`);
    for (const record of records) console.log(`${host} ${normaliseAddress(record.address)}`);
  }
}

async function check(allowedFile, logFiles) {
  const allowedText = fs.readFileSync(allowedFile, "utf8");
  const allowed = parseAllowed(allowedText);
  const domains = allowedDomains(parseAllowedHosts(allowedText));
  let failed = false;
  for (const file of logFiles) {
    const text = fs.existsSync(file) ? fs.readFileSync(file, "utf8") : "";
    for (const line of unreadableLines(text))
      console.log(`    ${path.basename(file)}: unreadable sample line, ignored  (${line})`);
    for (const { address, line } of foreignConnections(text, allowed)) {
      if (await allowedByReverseDns(address, domains)) {
        console.log(`    ${path.basename(file)}: ${address} allowed by its reverse DNS name (an allowed host's domain)`);
        continue;
      }
      console.log(`    ${path.basename(file)}: ${address}  (${line})`);
      failed = true;
    }
  }
  return failed;
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const [command, ...rest] = process.argv.slice(2);
  if (command === "resolve") {
    await resolve(rest.flatMap((value) => value.split(/[\s,]+/)).filter(Boolean));
  } else if (command === "check" && rest.length >= 1) {
    process.exitCode = (await check(rest[0], rest.slice(1))) ? 1 : 0;
  } else {
    console.error("usage: e2e-net-check.mjs resolve <host>... | check <allowed-hosts> <net-log>...");
    process.exitCode = 2;
  }
}
