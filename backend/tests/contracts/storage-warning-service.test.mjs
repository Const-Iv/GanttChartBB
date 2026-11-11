import { after, before, describe, it } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import fs from "node:fs";
import path from "node:path";
import { spawn, spawnSync } from "node:child_process";
import { randomUUID } from "node:crypto";

const require = createRequire(import.meta.url);
fs.mkdirSync(path.resolve("tmp"), { recursive: true });
const fixtureDir = fs.mkdtempSync(path.resolve("tmp", "qa-storage-warning-service-"));
process.env.DB_PATH = path.join(fixtureDir, "fixture.sqlite");
const db = require("../../src/db");
const Database = require("better-sqlite3");
const { createStorageWarningService, STORAGE_WARNING_THRESHOLD_BYTES: threshold } = require("../../src/storageWarningService");
const interval = db.STORAGE_WARNING_INTERVAL_MS;
const grace = db.STORAGE_WARNING_DISPLAY_GRACE_MS;
const start = Date.parse("2026-11-11T00:00:00Z");
const dbModule = require.resolve("../../src/db");
const childCode = (body) => `const db = require(${JSON.stringify(dbModule)}); ${body}`;
const child = (code, env = {}) => spawnSync(process.execPath, ["-e", code], {
  env: { ...process.env, ...env }, encoding: "utf8",
});
const service = (overrides = {}) => createStorageWarningService({
  now: () => start, statfs: () => ({ bavail: threshold - 1, bsize: 1 }),
  logger: { warn: () => {} }, ...overrides,
});
before(() => db.initDb());
after(() => fs.rmSync(fixtureDir, { recursive: true, force: true }));

describe("storage warning measurement and durable account quota", () => {
  it("uses available blocks at the DB directory and a strict decimal 10 GB threshold", () => {
    for (const freeBytes of [0, threshold - 1, threshold, threshold + 1]) {
      let measuredPath;
      let writes = 0;
      const instance = service({
        statfs: (directory) => { measuredPath = directory; return { bavail: freeBytes / 2, bsize: 2, bfree: 999 }; },
        isEligible: () => true,
        claim: () => { writes += 1; return randomUUID(); },
      });
      const check = instance.check(" User ");
      assert.deepEqual(check, { available: true, principal: "user", freeBytes, thresholdBytes: threshold,
        checkedAt: new Date(start).toISOString(), low: freeBytes < threshold, eligible: freeBytes < threshold });
      assert.equal(measuredPath, path.dirname(process.env.DB_PATH));
      assert.equal(instance.claim("user").show, freeBytes < threshold);
      assert.equal(writes, freeBytes < threshold ? 1 : 0);
    }
  });

  it("normalizes accounts and reserves 30s grace beyond the exact 12h interval", () => {
    assert.equal(db.isStorageWarningClaimToken(db.claimStorageWarning(" Alice ", start)), true);
    assert.equal(db.claimStorageWarning("ALICE", start), null);
    assert.equal(db.isStorageWarningClaimToken(db.claimStorageWarning("bob", start)), true);
    for (const offset of [interval - 1, interval, interval + grace - 1]) {
      assert.equal(db.isStorageWarningEligible("alice", start + offset), false);
      assert.equal(db.claimStorageWarning("alice", start + offset), null);
    }
    assert.equal(db.isStorageWarningEligible("alice", start + interval + grace), true);
    assert.equal(db.isStorageWarningClaimToken(db.claimStorageWarning("alice", start + interval + grace)), true);
    assert.equal(db.claimStorageWarning("alice", start - 1), null);
    assert.equal(db.isStorageWarningEligible("alice", start - 1), false);
  });

  it("permits at most two claims in any half-open rolling 24h window", () => {
    const accepted = [];
    for (let offset = 0; offset <= 72 * 60; offset += 17) {
      const timestamp = start + offset * 60_000;
      if (db.claimStorageWarning("rolling", timestamp)) accepted.push(timestamp);
    }
    assert.ok(accepted.length >= 5);
    for (const end of accepted) assert.ok(accepted.filter(time => time > end - 2 * interval && time <= end).length <= 2);
    assert.ok(db.claimStorageWarning("boundary", start));
    assert.ok(db.claimStorageWarning("boundary", start + interval + grace));
    assert.equal(db.claimStorageWarning("boundary", start + 2 * (interval + grace) - 1), null);
    assert.ok(db.claimStorageWarning("boundary", start + 2 * (interval + grace)));
  });

  it("keeps actual shows >=12h apart with the first delayed 30s and the next immediate", () => {
    assert.ok(db.claimStorageWarning("actual-display", start));
    const actualShows = [start + grace];
    for (let index = 1; index < 7; index += 1) {
      const nextClaim = start + index * (interval + grace);
      assert.equal(db.claimStorageWarning("actual-display", nextClaim - 1), null);
      assert.ok(db.claimStorageWarning("actual-display", nextClaim));
      actualShows.push(nextClaim);
    }
    for (let index = 1; index < actualShows.length; index += 1) assert.ok(actualShows[index] - actualShows[index - 1] >= interval);
    for (const end of actualShows) assert.ok(actualShows.filter(time => time > end - 2 * interval && time <= end).length <= 2);
  });

  it("releases only a matching unshown reservation and never a newer or another account's token", () => {
    const first = db.claimStorageWarning("release", start);
    const other = db.claimStorageWarning("release-other", start);
    assert.equal(db.releaseStorageWarning("release", other), false);
    assert.equal(db.releaseStorageWarning("release-other", first), false);
    assert.equal(db.isStorageWarningEligible("release", start), false);
    assert.equal(db.releaseStorageWarning(" RELEASE ", first), true);
    assert.equal(db.isStorageWarningEligible("release", start), true);
    assert.equal(db.releaseStorageWarning("release", first), false);
    const next = db.claimStorageWarning("release", start);
    assert.notEqual(next, first);
    assert.equal(db.releaseStorageWarning("release", first), false);
    assert.equal(db.isStorageWarningEligible("release", start), false);
    const rotated = db.claimStorageWarning("release", start + interval + grace);
    assert.notEqual(rotated, next);
    assert.equal(db.releaseStorageWarning("release", next), false);
    assert.equal(db.isStorageWarningEligible("release", start + interval + grace), false);
    assert.throws(() => db.releaseStorageWarning("release", "invalid"));
    const instance = service();
    const reservation = instance.claim("service-release");
    assert.equal(reservation.validForMs, grace);
    assert.equal(db.isStorageWarningClaimToken(reservation.claimToken), true);
    assert.deepEqual(instance.release("SERVICE-RELEASE", reservation.claimToken), { released: true });
  });

  it("reads the persisted receipt after a new process and connection", () => {
    assert.equal(service().claim("restart").show, true);
    const result = child(childCode(`console.log(JSON.stringify({
      eligible: db.isStorageWarningEligible('RESTART', ${start}),
      claimed: db.claimStorageWarning('restart', ${start})
    }));`));
    assert.equal(result.status, 0, result.stderr);
    assert.deepEqual(JSON.parse(result.stdout), { eligible: false, claimed: null });
    assert.equal(service().check("restart").eligible, false);
  });

  it("atomically admits one of multiple processes claiming the same account", async () => {
    const results = await Promise.all(Array.from({ length: 6 }, () => new Promise((resolve, reject) => {
      const worker = spawn(process.execPath, ["-e", childCode(`console.log(db.claimStorageWarning('race', ${start}));`)], { env: process.env });
      let output = "", errors = "";
      worker.stdout.on("data", chunk => { output += chunk; });
      worker.stderr.on("data", chunk => { errors += chunk; });
      worker.on("error", reject);
      worker.on("exit", code => code === 0 ? resolve(output.trim()) : reject(new Error(errors)));
    })));
    assert.equal(results.filter(result => db.isStorageWarningClaimToken(result)).length, 1);
    assert.equal(results.filter(result => result === "null").length, 5);
  });

  it("fails closed for disk/read/write errors, logging only a bounded safe warning", () => {
    const warnings = [];
    const fail = () => { throw new Error("SQLITE_FULL /private/path secret account"); };
    for (const overrides of [{ statfs: fail }, { statfs: () => ({ bavail: NaN, bsize: 1 }) }, { isEligible: fail }]) {
      const instance = service({ ...overrides, logger: { warn: message => warnings.push(message) } });
      for (let i = 0; i < 3; i += 1) assert.deepEqual(instance.check("failure"), { available: false, code: "STORAGE_WARNING_UNAVAILABLE" });
    }
    let writes = 0;
    const instance = service({ claim: () => { writes += 1; fail(); }, logger: { warn: message => warnings.push(message) } });
    assert.deepEqual(instance.claim("failure"), { show: false, code: "STORAGE_WARNING_UNAVAILABLE" });
    assert.equal(writes, 1);
    assert.equal(warnings.length, 4);
    for (const message of warnings) assert.equal(/private|secret|account/.test(message), false);
    const unknown = service({ claim: (principal, time) => { db.claimStorageWarning(principal, time); fail(); } });
    assert.equal(unknown.claim("unknown-outcome").show, false);
    assert.equal(unknown.check("unknown-outcome").eligible, false);
    const releaseFailure = service({ release: fail });
    assert.deepEqual(releaseFailure.release("failure", randomUUID()), { released: false, code: "STORAGE_WARNING_UNAVAILABLE" });
    const fullDisk = service({ statfs: () => ({ bavail: 0, bsize: 4096 }), claim: () => {
      throw Object.assign(new Error("disk full"), { code: "SQLITE_FULL" });
    } });
    assert.equal(fullDisk.check("full-disk").freeBytes, 0);
    assert.deepEqual(fullDisk.claim("full-disk"), { show: false, code: "STORAGE_WARNING_UNAVAILABLE" });
    for (const stats of [{ bavail: -1, bsize: -1 }, { bavail: 1, bsize: 0 }, { bavail: Infinity, bsize: 1 }]) {
      assert.equal(service({ statfs: () => stats }).check("invalid-statfs").available, false);
    }
  });

  it("adds only the new migration and never auto-applies it in production", () => {
    assert.equal(db.getMigrationStatus().applied.some(row => row.id === "20261111_storage_warning_receipts"), true);
    const schema = new Database(process.env.DB_PATH, { readonly: true });
    assert.deepEqual(schema.prepare("PRAGMA table_info(storage_warning_receipts)").all().map(row => [row.name, row.pk]), [["username_key", 1], ["last_shown_ms", 0], ["claim_token", 0]]);
    schema.close();
    const productionPath = path.join(fixtureDir, "production-empty.sqlite");
    const result = child(childCode("try { db.initDb(); process.exit(2); } catch { console.log(db.getMigrationStatus().pending.some(row => row.id === '20261111_storage_warning_receipts')); }"), {
      NODE_ENV: "production", DB_AUTO_MIGRATE: "1", DB_PATH: productionPath,
    });
    assert.equal(result.status, 0, result.stderr);
    assert.equal(result.stdout.trim(), "true");
    const production = new Database(productionPath, { readonly: true });
    assert.equal(production.prepare("SELECT name FROM sqlite_master WHERE name = 'storage_warning_receipts'").get(), undefined);
    production.close();
  });
});
