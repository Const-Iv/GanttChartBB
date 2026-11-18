import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { describe, it } from "node:test";

process.env.DB_PATH = ":memory:";
const require = createRequire(import.meta.url);
const { createTimeTrackerConnectionService } = require("../../src/timeTrackerConnectionService");

const createFixture = ({ catalogOverride, beforeCatalog, beforeReport } = {}) => {
  const rows = new Map();
  const boundaryCalls = [];
  const normalized = (username) => username.trim().toLowerCase();
  const store = {
    get: (username) => { boundaryCalls.push("store.get"); return rows.get(normalized(username)) || null; },
    upsert: (username, input) => {
      boundaryCalls.push("store.upsert");
      const usernameKey = normalized(username);
      const previous = rows.get(usernameKey);
      const row = {
        usernameKey,
        envelope: input.envelope,
        authType: input.authType,
        accountLabel: input.accountLabel,
        createdAt: previous?.createdAt || input.verifiedAt,
        updatedAt: input.verifiedAt,
        lastVerifiedAt: input.verifiedAt,
        reconnectRequired: false,
      };
      rows.set(usernameKey, row);
      return row;
    },
    delete: (username) => rows.delete(normalized(username)),
    markReconnectRequired: (username, expectedEnvelope) => {
      const row = rows.get(normalized(username));
      if (!row || !expectedEnvelope || JSON.stringify(row.envelope) !== JSON.stringify(expectedEnvelope)) return false;
      row.reconnectRequired = true;
      return true;
    },
  };
  const credentialCrypto = {
    encrypt: (token) => ({ version: 1, ciphertext: `encrypted:${token}` }),
    decrypt: (envelope) => envelope.ciphertext.replace("encrypted:", ""),
  };
  const catalog = catalogOverride || {
    company: { id: "company-1", name: "Company", timezone: "UTC", revision: 10 },
    members: [{ id: "private-member", email: "private@example.com" }],
    tasks: [{ id: "private-task" }],
    projects: [{ id: "project-1", name: "Project", companyId: "company-1", archived: false, policy: { capture_enabled: true }, memberIds: ["private-member"], revision: 4 }],
  };
  const apiCalls = [];
  const service = createTimeTrackerConnectionService({
    store,
    createCredentialCrypto: () => { boundaryCalls.push("crypto"); return credentialCrypto; },
    createApiClient: ({ token }) => { boundaryCalls.push("api"); return { token }; },
    loadCatalog: async ({ api }) => {
      apiCalls.push({ kind: "catalog", token: api.token });
      await beforeCatalog?.(api);
      if (["invalid-token", "forbidden-token"].includes(api.token)) {
        const error = new Error("Invalid Time Tracker token.");
        error.code = "upstream_unauthorized";
        error.status = api.token === "forbidden-token" ? 403 : 401;
        throw error;
      }
      return catalog;
    },
    loadReport: async ({ api, catalog: selectedCatalog, ...input }) => {
      apiCalls.push({ kind: "report", token: api.token, input });
      await beforeReport?.(api);
      assert.equal(selectedCatalog, catalog);
      return { source: "time-tracker", ...input, countedSeconds: 1, complete: true, rows: [{ seconds: 1, taskId: "native-id", sources: [{ seconds: 1, timeSource: "tracked", platformOrigin: "macos" }] }] };
    },
    now: () => new Date("2026-07-29T12:00:00.000Z"),
  });
  return { apiCalls, boundaryCalls, rows, service };
};

describe("Time Tracker connection service", () => {
  it("verifies before storing and does not replace a working connection on invalid input", async () => {
    const { rows, service } = createFixture();
    const connected = await service.connect("Owner@example.com", { token: "valid-token", accountLabel: "Work" });
    assert.deepEqual(connected, {
      status: "connected",
      authType: "api_key",
      accountLabel: "Work",
      lastVerifiedAt: "2026-07-29T12:00:00.000Z",
    });
    const savedBeforeFailure = structuredClone(rows.get("owner@example.com"));

    await assert.rejects(
      service.connect("owner@example.com", { token: "invalid-token" }),
      (error) => error.code === "upstream_unauthorized" && error.status === 401,
    );
    assert.deepEqual(rows.get("owner@example.com"), savedBeforeFailure);
  });

  it("isolates catalog, report, status, and disconnect by principal", async () => {
    const { apiCalls, service } = createFixture();
    await service.connect("first@example.com", { token: "first-token" });
    await service.connect("second@example.com", { token: "second-token" });

    assert.equal((await service.getStatus("first@example.com")).status, "connected");
    const catalog = await service.loadCatalog("first@example.com");
    assert.equal(catalog.company.id, "company-1");
    const report = await service.loadReport("second@example.com", {
      api: { token: "attacker-override" },
      catalog: { company: { id: "attacker" } },
      projectId: "project-1",
      from: "2026-07-01",
      to: "2026-07-02",
    });
    assert.equal(report.projectId, "project-1");
    assert.equal(report.source, "time-tracker");
    assert.equal(report.countedSeconds, 1);
    assert.equal(report.rows[0].seconds, 1);
    assert.equal(report.rows[0].taskId, "native-id");
    assert.equal(catalog.source, "time-tracker");
    assert.deepEqual(Object.keys(catalog).sort(), ["company", "projects", "source"]);
    assert.deepEqual(Object.keys(catalog.company).sort(), ["id", "name", "timezone"]);
    assert.deepEqual(Object.keys(catalog.projects[0]).sort(), ["archived", "companyId", "id", "name"]);
    assert.equal(apiCalls.at(-1).token, "second-token");

    assert.deepEqual(await service.disconnect("first@example.com"), { status: "disconnected" });
    assert.equal((await service.getStatus("first@example.com")).status, "disconnected");
    assert.equal((await service.getStatus("second@example.com")).status, "connected");
  });

  it("marks a connection for reconnect after upstream authorization rejection", async () => {
    const { rows, service } = createFixture();
    for (const token of ["invalid-token", "forbidden-token"]) {
      await service.connect("owner@example.com", { token: "valid-token" });
      rows.get("owner@example.com").envelope = { version: 1, ciphertext: `encrypted:${token}` };
      await assert.rejects(service.loadCatalog("owner@example.com"), error => error.code === "upstream_unauthorized");
      assert.equal((await service.getStatus("owner@example.com")).status, "reconnect_required");
      await assert.rejects(service.loadReport("owner@example.com", {}), { code: "reconnect_required" });
      await service.connect("owner@example.com", { token: "reconnected-token" });
      assert.equal((await service.getStatus("owner@example.com")).status, "connected");
    }
  });

  it("rejects missing principals and missing connections without inventing a shared owner", async () => {
    const { service } = createFixture();
    await assert.rejects(service.getStatus(""), (error) => error.code === "integration_requires_auth");
    await assert.rejects(service.loadCatalog("missing@example.com"), (error) => error.code === "not_connected");
  });

  it("does not store a token when the account has no API-visible company", async () => {
    const { rows, service } = createFixture({ catalogOverride: { company: null, projects: [] } });
    await assert.rejects(
      service.connect("owner@example.com", { token: "valid-but-no-company-access" }),
      (error) => error.code === "no_accessible_company" && error.status === 403,
    );
    assert.equal(rows.size, 0);
  });
});

it("rejects malformed connection input without writing or sending a request", async () => {
  const { rows, apiCalls, service } = createFixture();
  for (const input of [null, {}, { token: "" }, { token: "x".repeat(4097) }, { token: "bad\nkey" }, { token: "valid", accountLabel: "x".repeat(129) }]) {
    await assert.rejects(service.connect("owner", input), error => error.status === 400);
  }
  assert.equal(rows.size, 0);
  assert.equal(apiCalls.length, 0);
});

it("fails before upstream access or storage when the master is unavailable", async () => {
  const { createTimeTrackerCredentialCrypto } = require("../../src/timeTrackerCredentialCrypto");
  const service = createTimeTrackerConnectionService({
    createCredentialCrypto: () => createTimeTrackerCredentialCrypto({ encodedKey: "" }),
    createApiClient: () => { assert.fail("must not send credentials without a configured master"); },
    store: { upsert: () => { assert.fail("must not save credentials without encryption"); } },
  });
  await assert.rejects(service.connect("owner", { token: "synthetic-fixture" }), { code: "integration_not_configured" });
});

const deferred = () => {
  let resolve;
  const promise = new Promise(done => { resolve = done; });
  return { promise, resolve };
};

for (const status of [401, 403]) {
  for (const operation of ["loadCatalog", "loadReport"]) {
    it(`ignores stale ${operation} ${status} after a replacement connection`, async () => {
      const started = deferred();
      const release = deferred();
      let shouldDelay = false;
      const rejectOldRequest = async api => {
        if (!shouldDelay || api.token !== "old-token") return;
        started.resolve();
        await release.promise;
        throw Object.assign(new Error("synthetic authorization failure"), { status });
      };
      const { rows, service } = createFixture({
        [operation === "loadCatalog" ? "beforeCatalog" : "beforeReport"]: rejectOldRequest,
      });
      await service.connect("Owner@example.com", { token: "old-token" });
      shouldDelay = true;
      const rejected = assert.rejects(service[operation]("owner@example.com", {}), error => error.status === status);
      await started.promise;
      await service.connect("OWNER@example.com", { token: "replacement-token" });
      const replacement = structuredClone(rows.get("owner@example.com"));
      release.resolve();
      await rejected;
      assert.deepEqual(rows.get("owner@example.com"), replacement);
      assert.equal((await service.getStatus("owner@example.com")).status, "connected");
    });
  }
}

it("orders disconnect after an earlier connect while other principals stay independent", async () => {
  const started = deferred();
  const release = deferred();
  const { service } = createFixture({ beforeCatalog: async api => {
    if (api.token !== "delayed-token") return;
    started.resolve();
    await release.promise;
  } });
  const order = [];
  const connecting = service.connect(" Owner@example.com ", { token: "delayed-token" }).then(value => { order.push("connect"); return value; });
  await started.promise;
  let disconnected = false;
  const disconnecting = service.disconnect("OWNER@example.com").then(value => { disconnected = true; order.push("disconnect"); return value; });
  await service.connect("independent@example.com", { token: "independent-token" });
  assert.equal(disconnected, false);
  release.resolve();
  assert.equal((await connecting).status, "connected");
  assert.deepEqual(await disconnecting, { status: "disconnected" });
  assert.deepEqual(order, ["connect", "disconnect"]);
  assert.equal((await service.getStatus("owner@example.com")).status, "disconnected");
  assert.equal((await service.getStatus("independent@example.com")).status, "connected");
});

it("continues a principal's mutation queue after a failed connect without unhandled rejections", async () => {
  const started = deferred();
  const release = deferred();
  const { service } = createFixture({ beforeCatalog: async api => {
    if (api.token !== "failing-token") return;
    started.resolve();
    await release.promise;
    throw new Error("synthetic failed connect");
  } });
  const failed = assert.rejects(service.connect("owner", { token: "failing-token" }), /synthetic failed connect/);
  await started.promise;
  const connecting = service.connect("OWNER", { token: "valid-next-token" });
  const disconnecting = service.disconnect("owner");
  release.resolve();
  await failed;
  assert.equal((await connecting).status, "connected");
  assert.equal((await disconnecting).status, "disconnected");
  assert.equal((await service.getStatus("owner")).status, "disconnected");
  await service.connect("owner", { token: "fresh-token" });
  assert.equal((await service.getStatus("owner")).status, "connected");
});

it("rejects control and formatting characters in account labels before any boundary call", async () => {
  const { apiCalls, boundaryCalls, rows, service } = createFixture();
  await service.connect("owner", { token: "valid-token", accountLabel: "  Readable label  " });
  const original = structuredClone(rows.get("owner"));
  assert.equal(original.accountLabel, "Readable label");
  const before = [...boundaryCalls];
  const beforeApiCalls = apiCalls.length;
  for (const accountLabel of ["a\nb", "a\tb", "a\u0085b", "a\u200Db", "a\u202Eb", "a".repeat(129)]) {
    await assert.rejects(service.connect("owner", { token: "replacement-token", accountLabel }), {
      code: "invalid_account_label", status: 400,
    });
    assert.deepEqual(rows.get("owner"), original);
    assert.deepEqual(boundaryCalls, before);
    assert.equal(apiCalls.length, beforeApiCalls);
  }
});

for (const action of ["connect", "connect-disconnect", "failed-connect"]) {
  it(`waits for pending ${action} before reading the same principal's status`, async () => {
    const started = deferred();
    const release = deferred();
    const { service } = createFixture({ beforeCatalog: async api => {
      if (api.token !== "pending-token") return;
      started.resolve();
      await release.promise;
      if (action === "failed-connect") throw new Error("synthetic rejected connection");
    } });
    if (action === "failed-connect") await service.connect("owner", { token: "original-token", accountLabel: "Original" });
    const connecting = service.connect(" Owner ", { token: "pending-token", accountLabel: "New" });
    const completion = action === "failed-connect" ? assert.rejects(connecting, /synthetic rejected connection/) : connecting;
    await started.promise;
    const disconnecting = action === "connect-disconnect" ? service.disconnect("OWNER") : null;
    let statusResolved = false;
    const statusPromise = service.getStatus("OWNER").then(value => { statusResolved = true; return value; });
    const independent = await service.getStatus("independent-owner");
    assert.deepEqual(independent, { status: "disconnected" });
    await new Promise(resolve => setImmediate(resolve));
    const resolvedBeforeRelease = statusResolved;
    release.resolve();
    await completion;
    if (disconnecting) await disconnecting;
    const status = await statusPromise;
    assert.equal(resolvedBeforeRelease, false);
    if (action === "connect-disconnect") {
      assert.deepEqual(status, { status: "disconnected" });
    } else {
      assert.equal(status.status, "connected");
      assert.equal(status.accountLabel, action === "failed-connect" ? "Original" : "New");
    }
    assert.deepEqual(await service.getStatus("owner"), status);
  });
}
