import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { after, describe, it } from "node:test";
import { createRequire } from "node:module";
import { execFileSync } from "node:child_process";

const require = createRequire(import.meta.url);
const tmpDir = path.resolve(process.cwd(), "tmp");
const dbPath = path.join(tmpDir, `qa-time-tracker-store-${process.pid}-${Date.now()}.sqlite`);
fs.mkdirSync(tmpDir, { recursive: true });
process.env.DB_PATH = dbPath;
process.env.DB_AUTO_MIGRATE = "1";
process.env.DB_STRICT_SCHEMA = "0";

const {
  deleteTimeTrackerConnection,
  getTimeTrackerConnection,
  initDb,
  getMigrationStatus,
  upsertTimeDoctorConnection,
  getTimeDoctorConnection,
  markTimeTrackerConnectionReconnectRequired,
  upsertTimeTrackerConnection,
} = require("../../src/db");

after(() => {
  for (const suffix of ["", "-shm", "-wal"]) {
    const candidate = `${dbPath}${suffix}`;
    if (fs.existsSync(candidate)) fs.unlinkSync(candidate);
  }
});

describe("Time Tracker connection store", () => {
  it("normalizes the principal and atomically replaces only that principal's envelope", () => {
    initDb();
    const firstEnvelope = { version: 1, iv: "a", ciphertext: "first", tag: "b" };
    const secondEnvelope = { version: 1, iv: "c", ciphertext: "second", tag: "d" };

    const created = upsertTimeTrackerConnection("  Owner@Example.COM ", {
      envelope: firstEnvelope,
      authType: "api_key",
      accountLabel: "Owner account",
      verifiedAt: "2026-07-29T12:00:00.000Z",
    });
    const replaced = upsertTimeTrackerConnection("owner@example.com", {
      envelope: secondEnvelope,
      authType: "api_key",
      accountLabel: null,
      verifiedAt: "2026-07-29T12:05:00.000Z",
    });

    assert.equal(created.usernameKey, "owner@example.com");
    assert.equal(replaced.usernameKey, "owner@example.com");
    assert.equal(replaced.createdAt, created.createdAt);
    assert.equal(replaced.updatedAt, "2026-07-29T12:05:00.000Z");
    assert.deepEqual(getTimeTrackerConnection(" OWNER@example.com ").envelope, secondEnvelope);
    assert.equal(getTimeTrackerConnection("owner@example.com").reconnectRequired, false);
  });

  it("isolates get, reconnect state, and delete by exact normalized owner", () => {
    upsertTimeTrackerConnection("second@example.com", {
      envelope: { version: 1, iv: "e", ciphertext: "third", tag: "f" },
      authType: "api_key",
      accountLabel: "Second",
      verifiedAt: "2026-07-29T12:10:00.000Z",
    });

    assert.equal(markTimeTrackerConnectionReconnectRequired("owner@example.com", getTimeTrackerConnection("owner@example.com").envelope), true);
    assert.equal(getTimeTrackerConnection("owner@example.com").reconnectRequired, true);
    assert.equal(getTimeTrackerConnection("second@example.com").reconnectRequired, false);
    assert.equal(deleteTimeTrackerConnection("missing@example.com"), false);
    assert.equal(deleteTimeTrackerConnection(" owner@example.com "), true);
    assert.equal(getTimeTrackerConnection("owner@example.com"), null);
    assert.equal(getTimeTrackerConnection("second@example.com").accountLabel, "Second");
  });
});

it("adds an independent migration to an existing database and preserves Time Doctor", () => {
  const Database = require("better-sqlite3");
  const td = upsertTimeDoctorConnection("same-owner", { envelope: { ciphertext: "td-preserved" } });
  const fixtureDb = new Database(dbPath);
  try {
    fixtureDb.exec("DROP TABLE time_tracker_connections");
    fixtureDb.prepare("DELETE FROM schema_migrations WHERE id = ?").run("20261118_time_tracker_connections");
    assert(getMigrationStatus().pending.some(row => row.id === "20261118_time_tracker_connections"));
    initDb();
    initDb();
    assert.equal(getMigrationStatus().pending.length, 0);
    assert.deepEqual(getTimeDoctorConnection("same-owner"), td);
    upsertTimeTrackerConnection("same-owner", { envelope: { ciphertext: "tt-only" } });
    assert.equal(getTimeTrackerConnection("same-owner").authType, "api_key");
    assert.equal(getTimeDoctorConnection("same-owner").envelope.ciphertext, "td-preserved");
    deleteTimeTrackerConnection("same-owner");
    assert.deepEqual(getTimeDoctorConnection("same-owner"), td);
    for (const username of [null, undefined, "", "  "]) {
      assert.throws(() => getTimeTrackerConnection(username));
    }
  } finally { fixtureDb.close(); }
});

it("marks reconnect only when the rejected envelope is still current", () => {
  const oldEnvelope = { version: 1, iv: "old", ciphertext: "old", tag: "old" };
  const newEnvelope = { version: 1, iv: "new", ciphertext: "new", tag: "new" };
  upsertTimeTrackerConnection("cas-owner", { envelope: oldEnvelope });
  upsertTimeTrackerConnection("cas-owner", { envelope: newEnvelope });
  const replacement = getTimeTrackerConnection("cas-owner");
  assert.equal(markTimeTrackerConnectionReconnectRequired("cas-owner", oldEnvelope), false);
  assert.equal(markTimeTrackerConnectionReconnectRequired("cas-owner"), false);
  assert.equal(markTimeTrackerConnectionReconnectRequired("cas-owner", null), false);
  assert.deepEqual(getTimeTrackerConnection("cas-owner"), replacement);
  assert.equal(markTimeTrackerConnectionReconnectRequired(" CAS-OWNER ", newEnvelope), true);
  assert.equal(getTimeTrackerConnection("cas-owner").reconnectRequired, true);
  deleteTimeTrackerConnection("cas-owner");
  assert.equal(markTimeTrackerConnectionReconnectRequired("cas-owner", newEnvelope), false);
});

it("reads and decrypts persisted personal credentials from a fresh server process", () => {
  const { createTimeTrackerCredentialCrypto } = require("../../src/timeTrackerCredentialCrypto");
  const crypto = createTimeTrackerCredentialCrypto({ encodedKey: Buffer.alloc(32, 29).toString("base64") });
  const stored = upsertTimeTrackerConnection("restart-owner", {
    envelope: crypto.encrypt("public-restart-token-fixture"),
    accountLabel: "Restart fixture",
  });
  const script = `
    const assert = require("node:assert/strict");
    const { getTimeTrackerConnection } = require("./backend/src/db");
    const { createTimeTrackerCredentialCrypto } = require("./backend/src/timeTrackerCredentialCrypto");
    const { createTimeTrackerConnectionService } = require("./backend/src/timeTrackerConnectionService");
    const crypto = createTimeTrackerCredentialCrypto({ encodedKey: Buffer.alloc(32, 29).toString("base64") });
    assert.equal(crypto.decrypt(getTimeTrackerConnection("restart-owner").envelope), "public-restart-token-fixture");
    assert.equal(getTimeTrackerConnection("another-restart-owner"), null);
    createTimeTrackerConnectionService().getStatus("restart-owner")
      .then(status => process.stdout.write(JSON.stringify(status)))
      .catch(() => process.exit(1));
  `;
  const output = execFileSync(process.execPath, ["-e", script], {
    cwd: process.cwd(),
    env: { DB_PATH: dbPath, DB_AUTO_MIGRATE: "0", DB_STRICT_SCHEMA: "1", NODE_ENV: "test" },
    encoding: "utf8",
    timeout: 10_000,
  });
  assert.deepEqual(JSON.parse(output), {
    status: "connected", authType: "api_key", accountLabel: "Restart fixture", lastVerifiedAt: stored.lastVerifiedAt,
  });
  assert.deepEqual(getTimeTrackerConnection("restart-owner"), stored);
  deleteTimeTrackerConnection("restart-owner");
});
