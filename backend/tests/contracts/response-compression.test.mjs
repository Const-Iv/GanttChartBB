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

const { initDb, saveProjectState } = require("../../src/db");
const { createApp } = require("../../src/index");

let server;
let baseUrl = "";

const createLargeProjectState = () => ({
  projectName: "Compression fixture",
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
    name: `Large response compression task ${index} with a deliberately repeated title payload`,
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
  it("compresses large JSON responses when the client accepts gzip", async () => {
    const response = await requestRaw(
      "/gant/api/state?projectId=qa-compression",
      { "Accept-Encoding": "gzip" }
    );

    assert.equal(response.statusCode, 200);
    assert.equal(response.headers["content-encoding"], "gzip");
    assert.match(String(response.headers.vary || ""), /Accept-Encoding/);

    const decompressed = zlib.gunzipSync(response.body);
    const payload = JSON.parse(decompressed.toString("utf8"));
    assert.equal(payload.state.tasksData.length, 180);
    assert.ok(response.body.length < decompressed.length / 5);
  });
});
