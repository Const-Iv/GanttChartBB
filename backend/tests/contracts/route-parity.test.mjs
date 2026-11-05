import { after, before, describe, it } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import fs from "node:fs";
import path from "node:path";

const require = createRequire(import.meta.url);

const dbPath = path.resolve(process.cwd(), "tmp", `qa-contracts-${Date.now()}.sqlite`);
process.env.DB_PATH = dbPath;
process.env.FRONTEND_ORIGIN = "*";

const { initDb, saveProjectState } = require("../../src/db");
const { createApp } = require("../../src/index");

let server;
let baseUrl = "";

const normalizeJson = (value) => {
  if (Array.isArray(value)) {
    return value.map(normalizeJson);
  }
  if (!value || typeof value !== "object") {
    return value;
  }

  const normalized = {};
  Object.keys(value)
    .sort()
    .forEach((key) => {
      normalized[key] = normalizeJson(value[key]);
    });
  return normalized;
};

const fetchJson = async (route) => {
  const response = await fetch(`${baseUrl}${route}`);
  const body = await response.json();
  return {
    status: response.status,
    body,
  };
};

before(() => {
  initDb();
  saveProjectState({
    projectName: "Route parity",
    projectStartDate: "2026-07-01T00:00:00.000Z",
    tasksData: [], groups: [], roles: [], taskTypes: [], workNorms: [], epicTemplates: [],
    resources: [{
      id: "resource-source",
      firstName: "Source",
      lastName: "Resource",
      nickname: "",
      aliases: [],
      roleId: null,
      color: "#000000",
      maxUnits: 40,
      hourlyRate: 0,
      isActive: true,
    }],
    resourceRates: [], resourceLoads: [], resourcePayments: [], serviceExpenses: [],
    assignments: [], resourceCalendars: [], reportingPeriods: [], weeklyProfile: null,
    weeklyReportHistory: [], weeklyReportLineConfig: [],
    importHistory: [{
      id: "parity-history",
      kind: "payment-csv",
      importedAt: "2026-07-29T12:00:00.000Z",
      sourceHash: null,
      sourceFileName: null,
      previewHours: null,
      actualHours: null,
      previewAccruedAmount: null,
      actualAccruedAmount: null,
      previewPaidAmount: 100,
      actualPaidAmount: 90,
    }],
  }, "qa-contracts");
  const app = createApp();
  server = app.listen(0);
  const address = server.address();
  assert(address && typeof address === "object" && typeof address.port === "number");
  baseUrl = `http://127.0.0.1:${address.port}`;
});

after(() => {
  if (server) {
    server.close();
  }
  if (fs.existsSync(dbPath)) {
    fs.unlinkSync(dbPath);
  }
});

describe("API route parity (/api/* vs /gant/api/*)", () => {
  const endpointCases = [
    { name: "health", path: "/health", query: "" },
    { name: "state", path: "/state", query: "?projectId=qa-contracts" },
    { name: "saves", path: "/saves", query: "?projectId=qa-contracts" },
    { name: "scenarios", path: "/scenarios", query: "?projectId=qa-contracts" },
    { name: "plans", path: "/plans", query: "?projectId=qa-contracts" },
    { name: "period-plans", path: "/period-plans", query: "?projectId=qa-contracts&kind=week" },
    { name: "period-replans", path: "/period-replans", query: "?projectId=qa-contracts" },
    { name: "planning optimization run", path: "/planning-optimization-runs/missing", query: "?projectId=qa-contracts" },
    { name: "time-doctor connection", path: "/time-doctor/connection", query: "" },
    { name: "resource safety preflight", path: "/state/resource-safety/missing", query: "?projectId=qa-contracts" },
    {
      name: "invalid resource merge preflight",
      path: "/state/resource-safety/resource-source",
      query: "?projectId=qa-contracts&targetResourceId=missing",
    },
    { name: "pm-plans", path: "/pm-plans", query: "?projectId=qa-contracts&scopeKind=project&scopeKey=project" },
    { name: "pm-plan-kpi", path: "/pm-plans/kpi", query: "?projectId=qa-contracts&scopeKind=project&scopeKey=project&cutoff=2026-07-30T12%3A00%3A00.000Z" },
    { name: "pm-plan-breakdown", path: "/pm-plans/missing/breakdown", query: "?projectId=qa-contracts" },
  ];

  endpointCases.forEach(({ name, path: endpointPath, query }) => {
    it(`keeps response parity for ${name}`, async () => {
      const [apiResponse, gantResponse] = await Promise.all([
        fetchJson(`/api${endpointPath}${query}`),
        fetchJson(`/gant/api${endpointPath}${query}`),
      ]);

      assert.equal(apiResponse.status, gantResponse.status);
      assert.deepEqual(
        normalizeJson(apiResponse.body),
        normalizeJson(gantResponse.body),
      );
      if (name === "invalid resource merge preflight") {
        assert.equal(apiResponse.status, 422);
        assert.equal(apiResponse.body.code, "RESOURCE_OPERATION_INVALID");
      }
      if (name === "state") {
        assert.equal(apiResponse.body.state.importHistory[0].id, "parity-history");
      }
    });
  });

  it("commits scenario transfers through both route mounts with the same revision contract", async () => {
    const source = await fetchJson("/api/state?projectId=qa-contracts");
    const apiProjectId = "qa-contracts-transfer-api";
    const gantProjectId = "qa-contracts-transfer-gant";
    saveProjectState(source.body.state, apiProjectId);
    saveProjectState(source.body.state, gantProjectId);

    const commit = async (prefix, targetProjectId, changeId) => {
      const response = await fetch(`${baseUrl}/${prefix}/period-plans/scenario-transfer?projectId=${targetProjectId}`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          kind: "custom",
          rangeId: "scenario:parity",
          label: "Scenario parity",
          source: "scenario_snapshot",
          versionKind: "scenario",
          snapshot: source.body.state,
          baselineName: "Scenario parity baseline",
          manifest: { scenarioId: "scenario-parity" },
          write: {
            changeId,
            baseProjectRevision: 1,
            baseViewRevision: 0,
          },
        }),
      });
      return { status: response.status, body: await response.json() };
    };

    const apiResponse = await commit("api", apiProjectId, "parity-transfer-api");
    const gantResponse = await commit("gant/api", gantProjectId, "parity-transfer-gant");

    assert.equal(apiResponse.status, 201, JSON.stringify(apiResponse.body));
    assert.equal(gantResponse.status, 201, JSON.stringify(gantResponse.body));
    assert.equal(apiResponse.body.acknowledgment.projectRevision, gantResponse.body.acknowledgment.projectRevision);
    assert.equal(apiResponse.body.acknowledgment.viewRevision, gantResponse.body.acknowledgment.viewRevision);
    assert.equal(apiResponse.body.item.source, gantResponse.body.item.source);
    assert.equal(apiResponse.body.item.payload.versionKind, gantResponse.body.item.payload.versionKind);
    assert.equal(apiResponse.body.baseline.name, gantResponse.body.baseline.name);

    const [apiState, gantState] = await Promise.all([
      fetchJson(`/api/state?projectId=${apiProjectId}`),
      fetchJson(`/gant/api/state?projectId=${gantProjectId}`),
    ]);
    assert.deepEqual(normalizeJson(apiState.body.state), normalizeJson(gantState.body.state));
  });

  it("exports the same read-only workspace v3 through both state mounts", async () => {
    const before = await fetchJson("/api/state/revision?projectId=qa-contracts");
    const [apiResponse, gantResponse] = await Promise.all([
      fetchJson("/api/state/workspace?projectId=qa-contracts"),
      fetchJson("/gant/api/state/workspace?projectId=qa-contracts"),
    ]);
    const after = await fetchJson("/api/state/revision?projectId=qa-contracts");

    assert.equal(apiResponse.status, 200);
    assert.equal(gantResponse.status, 200);
    assert.equal(apiResponse.body.version, 3);
    assert.deepEqual(normalizeJson(apiResponse.body), normalizeJson(gantResponse.body));
    assert.equal(apiResponse.body.state.projectName, "Route parity");
    assert.ok(Array.isArray(apiResponse.body.pmPlanVersions));
    assert.ok(Array.isArray(apiResponse.body.taskCompletionEvents));
    assert.equal(
      after.body.revision.projectRevision,
      before.body.revision.projectRevision,
      "workspace export must not mutate the project revision"
    );
  });

  it("rejects direct incremental import history writes through both mounts", async () => {
    const writeHistory = async (prefix, id) => {
      const response = await fetch(`${baseUrl}/${prefix}/state?projectId=qa-contracts`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          write: { changeId: `parity-${id}` },
          project: { name: "Route parity", startDate: "2026-07-01T00:00:00.000Z" },
          changes: { importHistory: { upsert: [{
            id,
            kind: "payment-csv",
            importedAt: "2026-07-29T13:00:00.000Z",
            sourceHash: null,
            sourceFileName: null,
            previewHours: null,
            actualHours: null,
            previewAccruedAmount: null,
            actualAccruedAmount: null,
            previewPaidAmount: 50,
            actualPaidAmount: 50,
          }] } },
        }),
      });
      assert.equal(response.status, 409);
      assert.equal((await response.json()).code, "IMPORT_HISTORY_PROTECTED");
    };

    await writeHistory("api", "api-write");
    await writeHistory("gant/api", "gant-write");

    const [apiResponse, gantResponse] = await Promise.all([
      fetchJson("/api/state?projectId=qa-contracts"),
      fetchJson("/gant/api/state?projectId=qa-contracts"),
    ]);
    assert.deepEqual(normalizeJson(apiResponse.body), normalizeJson(gantResponse.body));
    assert.deepEqual(
      apiResponse.body.state.importHistory.map((entry) => entry.id),
      ["parity-history"]
    );
  });

  it("applies and rolls back imports through either state mount with the same LIFO contract", async () => {
    const initial = await fetchJson("/api/state?projectId=qa-contracts");
    const baseProjectRevision = initial.body.revision.projectRevision;
    const applyResponse = await fetch(`${baseUrl}/api/state?projectId=qa-contracts`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        write: { changeId: "parity-import-apply", baseProjectRevision },
        project: { name: "Route parity", startDate: "2026-07-01T12:00:00.000Z" },
        changes: {
          resourcePayments: {
            upsert: [{
              id: "parity-payment",
              resourceId: "resource-1",
              date: "2026-07-31T00:00:00.000Z",
              amount: 25,
            }],
          },
        },
        importOperation: {
          type: "apply",
          kind: "payment-csv",
          entry: {
            id: "parity-reversible",
            kind: "payment-csv",
            importedAt: "2000-01-01T00:00:00.000Z",
            sourceHash: null,
            sourceFileName: null,
            previewHours: null,
            actualHours: null,
            previewAccruedAmount: null,
            actualAccruedAmount: null,
            previewPaidAmount: 25,
            actualPaidAmount: 25,
          },
        },
      }),
    });
    assert.equal(applyResponse.status, 200);
    const applyAck = await applyResponse.json();

    const [apiAfterApply, gantAfterApply] = await Promise.all([
      fetchJson("/api/state?projectId=qa-contracts"),
      fetchJson("/gant/api/state?projectId=qa-contracts"),
    ]);
    assert.deepEqual(normalizeJson(apiAfterApply.body), normalizeJson(gantAfterApply.body));
    assert.equal(apiAfterApply.body.state.importHistory[0].id, "parity-reversible");
    assert.equal(apiAfterApply.body.state.importHistory[0].rollbackAvailable, true);

    const nonLatestResponse = await fetch(`${baseUrl}/gant/api/state?projectId=qa-contracts`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        write: { changeId: "parity-import-wrong", baseProjectRevision: applyAck.projectRevision },
        project: { name: "Route parity", startDate: "2026-07-01T00:00:00.000Z" },
        changes: {},
        importOperation: { type: "rollback", importId: "parity-history" },
      }),
    });
    assert.equal(nonLatestResponse.status, 409);
    assert.equal((await nonLatestResponse.json()).code, "IMPORT_NOT_LATEST");

    const rollbackResponse = await fetch(`${baseUrl}/gant/api/state?projectId=qa-contracts`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        write: { changeId: "parity-import-rollback", baseProjectRevision: applyAck.projectRevision },
        project: { name: "Route parity", startDate: "2026-07-01T00:00:00.000Z" },
        changes: {},
        importOperation: { type: "rollback", importId: "parity-reversible" },
      }),
    });
    assert.equal(rollbackResponse.status, 200);

    const [apiAfterRollback, gantAfterRollback] = await Promise.all([
      fetchJson("/api/state?projectId=qa-contracts"),
      fetchJson("/gant/api/state?projectId=qa-contracts"),
    ]);
    assert.deepEqual(normalizeJson(apiAfterRollback.body), normalizeJson(gantAfterRollback.body));
    assert.equal(
      apiAfterRollback.body.state.resourcePayments.some((payment) => payment.id === "parity-payment"),
      false
    );
    assert.equal(
      apiAfterRollback.body.state.importHistory.some((entry) => entry.id === "parity-reversible"),
      false
    );
  });

  it("scopes authenticated view state, cache, ETag, and receipts by normalized user on both mounts", async () => {
    const authService = {
      enabled: true,
      login: (_req, res) => res.status(405).end(),
      session: (_req, res) => res.status(405).end(),
      logout: (_req, res) => res.status(405).end(),
      requireSession: (req, res, next) => {
        const username = req.headers["x-test-user"];
        if (typeof username !== "string" || !username.trim()) {
          res.status(401).json({ error: "unauthorized" });
          return;
        }
        req.auth = { username, access: { kind: "full" } };
        next();
      },
    };
    const authenticatedServer = createApp({
      authService,
      frontendOrigin: "http://127.0.0.1",
    }).listen(0);
    const address = authenticatedServer.address();
    assert(address && typeof address === "object" && typeof address.port === "number");
    const authenticatedBaseUrl = `http://127.0.0.1:${address.port}`;
    const request = (route, username, init = {}) =>
      fetch(`${authenticatedBaseUrl}${route}`, {
        ...init,
        headers: {
          "x-test-user": username,
          ...(init.body ? { "content-type": "application/json" } : {}),
          ...(init.headers || {}),
        },
      });

    try {
      const aliceInitial = await request("/api/state?projectId=qa-contracts", " Alice ");
      const bobInitial = await request("/gant/api/state?projectId=qa-contracts", "bob");
      assert.equal(aliceInitial.status, 200);
      assert.equal(bobInitial.status, 200);
      assert.notEqual(aliceInitial.headers.get("etag"), bobInitial.headers.get("etag"));
      const initialBody = await aliceInitial.json();

      const writeView = async (mount, username, activeTab) => {
        const response = await request(`${mount}/state?projectId=qa-contracts`, username, {
          method: "PATCH",
          body: JSON.stringify({
            write: {
              changeId: "same-browser-change-id",
              baseProjectRevision: initialBody.revision.projectRevision,
              baseViewRevision: 999,
            },
            project: {
              name: "Route parity",
              startDate: "2026-07-01T00:00:00.000Z",
              viewState: { activeTab, dictTab: "roles" },
            },
            changes: {},
          }),
        });
        assert.equal(response.status, 200);
        return response.json();
      };

      const aliceAck = await writeView("/api", "ALICE", "analytics");
      const bobAck = await writeView("/gant/api", " Bob ", "budget");
      assert.equal(aliceAck.viewRevision, 1);
      assert.equal(bobAck.viewRevision, 1);

      const aliceAfter = await request("/gant/api/state?projectId=qa-contracts", "alice");
      const aliceEtag = aliceAfter.headers.get("etag");
      assert.equal((await aliceAfter.json()).viewState.activeTab, "analytics");

      const bobWithAliceEtag = await request("/api/state?projectId=qa-contracts", "bob", {
        headers: { "if-none-match": aliceEtag },
      });
      assert.equal(bobWithAliceEtag.status, 200);
      assert.equal((await bobWithAliceEtag.json()).viewState.activeTab, "budget");
    } finally {
      await new Promise((resolve) => authenticatedServer.close(resolve));
    }
  });
});
