import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { after, describe, it } from "node:test";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const tmpDir = path.resolve(process.cwd(), "tmp");
const dbPath = path.join(tmpDir, `qa-time-doctor-store-${process.pid}-${Date.now()}.sqlite`);
fs.mkdirSync(tmpDir, { recursive: true });
process.env.DB_PATH = dbPath;
process.env.DB_AUTO_MIGRATE = "1";
process.env.DB_STRICT_SCHEMA = "0";

const {
  deleteTimeDoctorConnection,
  getTimeDoctorConnection,
  initDb,
  markTimeDoctorConnectionReconnectRequired,
  upsertTimeDoctorConnection,
} = require("../../src/db");

after(() => {
  for (const suffix of ["", "-shm", "-wal"]) {
    const candidate = `${dbPath}${suffix}`;
    if (fs.existsSync(candidate)) fs.unlinkSync(candidate);
  }
});

describe("Time Doctor connection store", () => {
  it("normalizes the principal and atomically replaces only that principal's envelope", () => {
    initDb();
    const firstEnvelope = { version: 1, iv: "a", ciphertext: "first", tag: "b" };
    const secondEnvelope = { version: 1, iv: "c", ciphertext: "second", tag: "d" };

    const created = upsertTimeDoctorConnection("  Owner@Example.COM ", {
      envelope: firstEnvelope,
      authType: "legacy_jwt",
      accountLabel: "Owner account",
      verifiedAt: "2026-07-29T12:00:00.000Z",
    });
    const replaced = upsertTimeDoctorConnection("owner@example.com", {
      envelope: secondEnvelope,
      authType: "legacy_jwt",
      accountLabel: null,
      verifiedAt: "2026-07-29T12:05:00.000Z",
    });

    assert.equal(created.usernameKey, "owner@example.com");
    assert.equal(replaced.usernameKey, "owner@example.com");
    assert.equal(replaced.createdAt, created.createdAt);
    assert.equal(replaced.updatedAt, "2026-07-29T12:05:00.000Z");
    assert.deepEqual(getTimeDoctorConnection(" OWNER@example.com ").envelope, secondEnvelope);
    assert.equal(getTimeDoctorConnection("owner@example.com").reconnectRequired, false);
  });

  it("isolates get, reconnect state, and delete by exact normalized owner", () => {
    upsertTimeDoctorConnection("second@example.com", {
      envelope: { version: 1, iv: "e", ciphertext: "third", tag: "f" },
      authType: "legacy_jwt",
      accountLabel: "Second",
      verifiedAt: "2026-07-29T12:10:00.000Z",
    });

    assert.equal(markTimeDoctorConnectionReconnectRequired("owner@example.com"), true);
    assert.equal(getTimeDoctorConnection("owner@example.com").reconnectRequired, true);
    assert.equal(getTimeDoctorConnection("second@example.com").reconnectRequired, false);
    assert.equal(deleteTimeDoctorConnection("missing@example.com"), false);
    assert.equal(deleteTimeDoctorConnection(" owner@example.com "), true);
    assert.equal(getTimeDoctorConnection("owner@example.com"), null);
    assert.equal(getTimeDoctorConnection("second@example.com").accountLabel, "Second");
  });
});
