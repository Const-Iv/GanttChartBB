import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { describe, it } from "node:test";

const require = createRequire(import.meta.url);
const {
  TimeTrackerCredentialError,
  createTimeTrackerCredentialCrypto,
} = require("../../src/timeTrackerCredentialCrypto");

const encodedKey = (byte) => Buffer.alloc(32, byte).toString("base64");

describe("Time Tracker credential encryption", () => {
  it("round-trips a token without storing plaintext and uses a fresh IV", () => {
    const crypto = createTimeTrackerCredentialCrypto({ encodedKey: encodedKey(7) });
    const token = "test-token-that-must-remain-secret";

    const first = crypto.encrypt(token);
    const second = crypto.encrypt(token);

    assert.deepEqual(Object.keys(first).sort(), ["ciphertext", "iv", "tag", "version"]);
    assert.equal(first.version, 1);
    assert.notEqual(first.iv, second.iv);
    assert.notEqual(first.ciphertext, second.ciphertext);
    assert.equal(JSON.stringify(first).includes(token), false);
    assert.equal(crypto.decrypt(first), token);
    assert.equal(crypto.decrypt(second), token);
  });

  it("fails closed with a redacted error for a wrong key or damaged tag", () => {
    const token = "secret-value-not-for-errors";
    const envelope = createTimeTrackerCredentialCrypto({ encodedKey: encodedKey(8) }).encrypt(token);
    const wrongKeyCrypto = createTimeTrackerCredentialCrypto({ encodedKey: encodedKey(9) });
    const damagedEnvelope = {
      ...envelope,
      tag: Buffer.alloc(16, 3).toString("base64"),
    };

    for (const decrypt of [
      () => wrongKeyCrypto.decrypt(envelope),
      () => createTimeTrackerCredentialCrypto({ encodedKey: encodedKey(8) }).decrypt(damagedEnvelope),
    ]) {
      assert.throws(decrypt, (error) => {
        assert.equal(error instanceof TimeTrackerCredentialError, true);
        assert.equal(error.code, "credential_unavailable");
        assert.equal(error.status, 503);
        assert.equal(error.message.includes(token), false);
        assert.equal(error.message.includes(envelope.ciphertext), false);
        assert.equal(error.message.toLowerCase().includes("authenticate"), false);
        return true;
      });
    }
  });

  it("rejects missing, malformed, or incorrectly sized encryption keys", () => {
    for (const value of ["", "not-base64!", Buffer.alloc(31).toString("base64"), Buffer.alloc(33).toString("base64"), encodedKey(1).slice(0, -1), `${encodedKey(1)}\n`, `${encodedKey(1).slice(0, -2)}F=`]) {
      assert.throws(
        () => createTimeTrackerCredentialCrypto({ encodedKey: value }),
        (error) => {
          assert.equal(error instanceof TimeTrackerCredentialError, true);
          assert.equal(error.code, "integration_not_configured");
          assert.equal(error.status, 503);
          return true;
        },
      );
    }
  });

  it("rejects malformed envelopes without exposing their contents", () => {
    const crypto = createTimeTrackerCredentialCrypto({ encodedKey: encodedKey(10) });
    const marker = "must-not-leak";

    assert.throws(
      () => crypto.decrypt({ version: 2, iv: marker, ciphertext: marker, tag: marker }),
      (error) => {
        assert.equal(error instanceof TimeTrackerCredentialError, true);
        assert.equal(error.code, "credential_unavailable");
        assert.equal(error.message.includes(marker), false);
        return true;
      },
    );
  });
});

it("separates provider keys without changing Time Doctor envelopes", () => {
  const { createTimeDoctorCredentialCrypto } = require("../../src/timeDoctorCredentialCrypto");
  const master = encodedKey(12);
  const td = createTimeDoctorCredentialCrypto({ encodedKey: master });
  const tt = createTimeTrackerCredentialCrypto({ encodedKey: master });
  const tdEnvelope = td.encrypt("doctor-fixture");
  const ttEnvelope = tt.encrypt("tracker-fixture");
  assert.throws(() => tt.decrypt(tdEnvelope), { code: "credential_unavailable" });
  assert.throws(() => td.decrypt(ttEnvelope), { code: "credential_unavailable" });
  assert.equal(td.decrypt(tdEnvelope), "doctor-fixture");
  assert.equal(createTimeTrackerCredentialCrypto({ encodedKey: master }).decrypt(ttEnvelope), "tracker-fixture");
});

it("uses only the explicit server master default and fails closed when missing", () => {
  // This worker process uses synthetic env values only.
  delete process.env.TIME_DOCTOR_CREDENTIALS_KEY_BASE64;
  assert.throws(() => createTimeTrackerCredentialCrypto(), { code: "integration_not_configured" });
  process.env.TIME_DOCTOR_CREDENTIALS_KEY_BASE64 = encodedKey(15);
  const envelope = createTimeTrackerCredentialCrypto().encrypt("fixture");
  assert.equal(createTimeTrackerCredentialCrypto({ encodedKey: encodedKey(15) }).decrypt(envelope), "fixture");
  delete process.env.TIME_DOCTOR_CREDENTIALS_KEY_BASE64;
});
