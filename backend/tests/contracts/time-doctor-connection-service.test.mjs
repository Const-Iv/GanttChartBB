import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { describe, it } from "node:test";

const require = createRequire(import.meta.url);
const { createTimeDoctorConnectionService } = require("../../src/timeDoctorConnectionService");

const createFixture = ({ catalogOverride } = {}) => {
  const rows = new Map();
  const normalized = (username) => username.trim().toLowerCase();
  const store = {
    get: (username) => rows.get(normalized(username)) || null,
    upsert: (username, input) => {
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
    markReconnectRequired: (username) => {
      const row = rows.get(normalized(username));
      if (!row) return false;
      row.reconnectRequired = true;
      return true;
    },
  };
  const credentialCrypto = {
    encrypt: (token) => ({ version: 1, ciphertext: `encrypted:${token}` }),
    decrypt: (envelope) => envelope.ciphertext.replace("encrypted:", ""),
  };
  const catalog = catalogOverride || {
    companies: [{ id: "company-1", name: "Company", timezone: "UTC" }],
    projects: [{ id: "project-1", name: "Project", companyId: "company-1", archived: false }],
  };
  const apiCalls = [];
  const service = createTimeDoctorConnectionService({
    store,
    createCredentialCrypto: () => credentialCrypto,
    createApiClient: ({ token }) => ({ token }),
    loadCatalog: async ({ api }) => {
      apiCalls.push({ kind: "catalog", token: api.token });
      if (api.token === "invalid-token") {
        const error = new Error("Invalid Time Doctor token.");
        error.code = "upstream_unauthorized";
        error.status = 401;
        throw error;
      }
      return catalog;
    },
    loadReport: async ({ api, catalog: selectedCatalog, ...input }) => {
      apiCalls.push({ kind: "report", token: api.token, input });
      assert.equal(selectedCatalog, catalog);
      return { ...input, companyTimezone: "UTC", projectName: "Project", rows: [] };
    },
    now: () => new Date("2026-07-29T12:00:00.000Z"),
  });
  return { apiCalls, rows, service };
};

describe("Time Doctor connection service", () => {
  it("verifies before storing and does not replace a working connection on invalid input", async () => {
    const { rows, service } = createFixture();
    const connected = await service.connect("Owner@example.com", { token: "valid-token", accountLabel: "Work" });
    assert.deepEqual(connected, {
      status: "connected",
      authType: "legacy_jwt",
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
    assert.equal(catalog.companies[0].id, "company-1");
    const report = await service.loadReport("second@example.com", {
      companyId: "company-1",
      projectId: "project-1",
      from: "2026-07-01",
      to: "2026-07-02",
    });
    assert.equal(report.projectId, "project-1");
    assert.equal(apiCalls.at(-1).token, "second-token");

    assert.deepEqual(await service.disconnect("first@example.com"), { status: "disconnected" });
    assert.equal((await service.getStatus("first@example.com")).status, "disconnected");
    assert.equal((await service.getStatus("second@example.com")).status, "connected");
  });

  it("marks a connection for reconnect after upstream authorization rejection", async () => {
    const { rows, service } = createFixture();
    await service.connect("owner@example.com", { token: "valid-token" });
    rows.get("owner@example.com").envelope = { version: 1, ciphertext: "encrypted:invalid-token" };

    await assert.rejects(
      service.loadCatalog("owner@example.com"),
      (error) => error.code === "upstream_unauthorized",
    );
    assert.equal((await service.getStatus("owner@example.com")).status, "reconnect_required");
  });

  it("rejects missing principals and missing connections without inventing a shared owner", async () => {
    const { service } = createFixture();
    await assert.rejects(service.getStatus(""), (error) => error.code === "integration_requires_auth");
    await assert.rejects(service.loadCatalog("missing@example.com"), (error) => error.code === "not_connected");
  });

  it("does not store a token when the account has no API-visible companies", async () => {
    const { rows, service } = createFixture({ catalogOverride: { companies: [], projects: [] } });
    await assert.rejects(
      service.connect("owner@example.com", { token: "valid-but-no-company-access" }),
      (error) => error.code === "no_accessible_companies" && error.status === 403,
    );
    assert.equal(rows.size, 0);
  });
});
