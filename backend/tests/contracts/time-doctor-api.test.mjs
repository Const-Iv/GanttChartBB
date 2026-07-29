import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { describe, it } from "node:test";

const require = createRequire(import.meta.url);
const { createTimeDoctorApiClient } = require("../../src/timeDoctorApi");

describe("shared Time Doctor API adapter", () => {
  it("sends the legacy JWT only in the upstream authorization header", async () => {
    const requests = [];
    const fetchImpl = async (url, init) => {
      requests.push({ url: String(url), init });
      return new Response(JSON.stringify({ data: [] }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    };
    const api = createTimeDoctorApiClient({
      token: "secret-token",
      fetchImpl,
      sleepImpl: async () => undefined,
    });

    const payload = await api.request("/companies");

    assert.deepEqual(payload, { data: [] });
    assert.equal(requests.length, 1);
    assert.equal(requests[0].init.headers.Authorization, "JWT secret-token");
    assert.equal(requests[0].url.includes("secret-token"), false);
    assert.equal(JSON.stringify(payload).includes("secret-token"), false);
  });
});
