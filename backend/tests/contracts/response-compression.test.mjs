import { after, before, describe, it } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import zlib from "node:zlib";

const require = createRequire(import.meta.url);

const dbPath = path.resolve(process.cwd(), "tmp", `qa-compression-${Date.now()}.sqlite`);
fs.mkdirSync(path.dirname(dbPath), { recursive: true });
process.env.DB_PATH = dbPath;
process.env.FRONTEND_ORIGIN = "*";

const { initDb, saveProjectState, saveNamedState } = require("../../src/db");
const { createApp } = require("../../src/index");

let server;
let baseUrl = "";
let savedStateId = "";

const createLargeProjectState = (
  projectName = "Compression fixture",
  taskNamePrefix = "Large response compression task"
) => ({
  projectName,
  projectStartDate: "2026-03-10T00:00:00.000Z",
  groups: [{ id: "group-1", name: "Core", color: "#FFD200", isCollapsed: false, order: 1 }],
  roles: [],
  taskTypes: [],
  workNorms: [],
  epicTemplates: [],
  resources: [],
  resourceRates: [],
  resourceLoads: [],
  resourcePayments: [],
  serviceExpenses: [],
  assignments: [],
  resourceCalendars: [],
  reportingPeriods: [],
  weeklyProfile: null,
  weeklyReportHistory: [],
  weeklyReportLineConfig: [],
  tasksData: Array.from({ length: 180 }, (_, index) => ({
    id: `task-${index}`,
    name: `${taskNamePrefix} ${index} with a deliberately repeated title payload`,
    startDate: "2026-03-10T00:00:00.000Z",
    duration: 2,
    dependencies: [],
    status: "todo",
    groupId: "group-1",
    parentId: null,
    isParent: false,
    isMilestone: false,
    isCollapsed: false,
    level: 0,
    order: index,
    taskTypeId: null,
    workUnits: 1,
    work: 1,
    assignedResources: [],
    progress: 0,
    breakDates: [],
    manualWorkingDates: [],
    plannedDailyHours: { "2026-03-10": 1 },
    segments: [
      {
        id: `segment-task-${index}-1`,
        startDate: "2026-03-10T00:00:00.000Z",
        duration: 2,
        status: "todo",
      },
    ],
    isCritical: false,
  })),
});

const requestRaw = (route, headers = {}) =>
  new Promise((resolve, reject) => {
    const request = http.get(`${baseUrl}${route}`, { headers }, (response) => {
      const chunks = [];
      response.on("data", (chunk) => chunks.push(chunk));
      response.on("end", () => {
        resolve({
          statusCode: response.statusCode,
          headers: response.headers,
          body: Buffer.concat(chunks),
        });
      });
    });
    request.on("error", reject);
  });

before(() => {
  initDb();
  saveProjectState(createLargeProjectState(), "qa-compression");
  savedStateId = saveNamedState("Compression saved state", undefined, "qa-compression").id;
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

describe("API response compression", () => {
  it("uses the fast gzip profile for a raw saved workspace even when Brotli is accepted", async () => {
    const response = await requestRaw(
      `/gant/api/saves/${encodeURIComponent(savedStateId)}/workspace?projectId=qa-compression`,
      { "Accept-Encoding": "br, gzip" },
    );

    assert.equal(response.statusCode, 200);
    assert.equal(response.headers["content-encoding"], "gzip");
    assert.equal(response.headers["cache-control"], "private, no-store");
    const decompressed = zlib.gunzipSync(response.body);
    const payload = JSON.parse(decompressed.toString("utf8"));
    assert.equal(payload.version, 3);
    assert.equal(payload.state.tasksData.length, 180);
  });

  it("respects explicit compression quality exclusions on the fast profile", async () => {
    const brotliResponse = await requestRaw(
      `/api/saves/${encodeURIComponent(savedStateId)}/workspace?projectId=qa-compression`,
      { "Accept-Encoding": "gzip;q=0, br;q=1" },
    );
    assert.equal(brotliResponse.statusCode, 200);
    assert.equal(brotliResponse.headers["content-encoding"], "br");
    assert.equal(
      JSON.parse(zlib.brotliDecompressSync(brotliResponse.body).toString("utf8")).version,
      3,
    );

    const identityResponse = await requestRaw(
      `/api/saves/${encodeURIComponent(savedStateId)}/workspace?projectId=qa-compression`,
      { "Accept-Encoding": "gzip;q=0, br;q=0" },
    );
    assert.equal(identityResponse.statusCode, 200);
    assert.equal(identityResponse.headers["content-encoding"], undefined);
    assert.equal(JSON.parse(identityResponse.body.toString("utf8")).version, 3);
  });

  it("compresses large JSON responses when the client accepts gzip", async () => {
    const response = await requestRaw(
      "/gant/api/state?projectId=qa-compression",
      { "Accept-Encoding": "gzip" }
    );

    assert.equal(response.statusCode, 200);
    assert.equal(response.headers["content-encoding"], "gzip");
    assert.match(String(response.headers.etag || ""), /^W\/"project-state-/);
    assert.match(String(response.headers.vary || ""), /Accept-Encoding/);

    const decompressed = zlib.gunzipSync(response.body);
    const payload = JSON.parse(decompressed.toString("utf8"));
    assert.equal(payload.state.tasksData.length, 180);
    assert.ok(response.body.length < decompressed.length / 5);
  });

  it("revalidates unchanged state and refreshes after the project changes", async () => {
    const projectId = "qa-revalidation";
    saveProjectState(
      createLargeProjectState("Revalidation fixture", "Revalidation task"),
      projectId
    );

    const first = await requestRaw(
      `/gant/api/state?projectId=${projectId}`,
      { "Accept-Encoding": "gzip" }
    );

    assert.equal(first.statusCode, 200);
    assert.equal(first.headers["content-encoding"], "gzip");
    assert.match(String(first.headers.etag || ""), /^W\/"project-state-/);
    const etag = first.headers.etag;

    const unchanged = await requestRaw(
      `/gant/api/state?projectId=${projectId}`,
      {
        "Accept-Encoding": "gzip",
        "If-None-Match": `W/"not-current", ${etag}`,
      }
    );

    assert.equal(unchanged.statusCode, 304);
    assert.equal(unchanged.headers.etag, etag);
    assert.equal(unchanged.headers["content-encoding"], undefined);
    assert.equal(unchanged.body.length, 0);

    await new Promise((resolve) => setTimeout(resolve, 5));
    saveProjectState(
      createLargeProjectState("Revalidation fixture updated", "Updated revalidation task"),
      projectId
    );

    const changed = await requestRaw(
      `/gant/api/state?projectId=${projectId}`,
      {
        "Accept-Encoding": "gzip",
        "If-None-Match": etag,
      }
    );

    assert.equal(changed.statusCode, 200);
    assert.equal(changed.headers["content-encoding"], "gzip");
    assert.notEqual(changed.headers.etag, etag);

    const decompressed = zlib.gunzipSync(changed.body);
    const payload = JSON.parse(decompressed.toString("utf8"));
    assert.equal(payload.state.projectName, "Revalidation fixture updated");
  });

  it("keeps missing project state response compatible with revalidation", async () => {
    const projectId = "qa-missing-project";
    const first = await requestRaw(`/gant/api/state?projectId=${projectId}`);

    assert.equal(first.statusCode, 200);
    assert.match(String(first.headers.etag || ""), /^W\/"project-state-/);
    assert.deepEqual(JSON.parse(first.body.toString("utf8")), {
      state: null,
      viewState: null,
      revision: {
        projectRevision: 0,
        viewRevision: 0,
        updatedAt: null,
        viewUpdatedAt: null,
      },
    });

    const wildcard = await requestRaw(
      `/gant/api/state?projectId=${projectId}`,
      { "If-None-Match": "*" }
    );

    assert.equal(wildcard.statusCode, 200);
    assert.deepEqual(JSON.parse(wildcard.body.toString("utf8")), {
      state: null,
      viewState: null,
      revision: {
        projectRevision: 0,
        viewRevision: 0,
        updatedAt: null,
        viewUpdatedAt: null,
      },
    });

    const unchanged = await requestRaw(
      `/gant/api/state?projectId=${projectId}`,
      { "If-None-Match": first.headers.etag }
    );

    assert.equal(unchanged.statusCode, 304);
    assert.equal(unchanged.body.length, 0);
  });
});
