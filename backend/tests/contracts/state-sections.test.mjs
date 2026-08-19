import { after, before, describe, it } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import fs from "node:fs";
import path from "node:path";

const require = createRequire(import.meta.url);
const Database = require("better-sqlite3");
const preparedStatements = [];
const originalPrepare = Database.prototype.prepare;
Database.prototype.prepare = function instrumentProjectStatePrepare(source, ...args) {
  preparedStatements.push(String(source));
  return originalPrepare.call(this, source, ...args);
};
const dbPath = path.resolve(process.cwd(), "tmp", `qa-state-sections-${Date.now()}.sqlite`);
fs.mkdirSync(path.dirname(dbPath), { recursive: true });
process.env.DB_PATH = dbPath;
process.env.FRONTEND_ORIGIN = "*";

const { initDb, saveProjectState } = require("../../src/db");
const { createApp } = require("../../src/index");

let server;
let baseUrl = "";
const projectId = "qa-state-sections";

const createFixture = () => ({
  projectName: "Sectioned large project",
  projectStartDate: "2026-08-18T00:00:00.000Z",
  planningPolicy: null,
  reportingTimezone: "Europe/Moscow",
  groups: [{ id: "group-1", name: "Core", color: "#FFD200", isCollapsed: false, order: 0 }],
  roles: [],
  taskTypes: [],
  workNorms: [],
  epicTemplates: [],
  resources: [],
  resourceRates: [],
  resourceLoads: [],
  administrativeWorkloadNorms: [{
    id: "admin-norm-1",
    resourceId: "resource-1",
    effectiveDate: "2026-08-18T00:00:00.000Z",
    mode: "detailed",
    capacityPercent: 0,
    fixedWeeklyHours: 0,
    dailyHoursPerWorkingDay: 1,
    weeklyCategoryHours: 2,
    otherWeeklyHours: 3,
  }],
  administrativeWorkloadFacts: [{
    id: "admin-fact-1",
    resourceId: "resource-1",
    date: "2026-08-18T00:00:00.000Z",
    category: "daily",
    hours: 2,
  }],
  resourcePayments: [],
  importHistory: [],
  serviceExpenses: [],
  assignments: [],
  resourceCalendars: [],
  reportingPeriods: [],
  weeklyProfile: null,
  weeklyReportHistory: [],
  weeklyReportLineConfig: [],
  tasksData: Array.from({ length: 2_600 }, (_, index) => ({
    id: `task-${index}`,
    name: `Deterministic large task ${index}`,
    startDate: "2026-08-18T00:00:00.000Z",
    duration: 1,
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
    plannedDailyHours: {},
    segments: [],
    isCritical: false,
  })),
});

const request = async (route, headers = {}) => {
  const response = await fetch(`${baseUrl}${route}`, { headers });
  const text = await response.text();
  return {
    status: response.status,
    headers: response.headers,
    text,
    body: text ? JSON.parse(text) : null,
  };
};

before(() => {
  initDb();
  saveProjectState(createFixture(), projectId);
  const app = createApp();
  server = app.listen(0);
  const address = server.address();
  assert(address && typeof address === "object");
  baseUrl = `http://127.0.0.1:${address.port}`;
});

after(() => {
  server?.close();
  Database.prototype.prepare = originalPrepare;
  if (fs.existsSync(dbPath)) fs.unlinkSync(dbPath);
});

describe("revision-consistent project state sections", () => {
  it("keeps the legacy response unchanged and reconstructs it from all sections", async () => {
    const full = await request(`/api/state?projectId=${projectId}`);
    const sectioned = await request(
      `/api/state?projectId=${projectId}&sections=shell,schedule,catalog,budget,reporting`,
    );

    assert.equal(full.status, 200);
    assert.equal(sectioned.status, 200);
    assert.ok(full.body.state);
    assert.equal(full.body.sections, undefined);
    const reconstructed = Object.assign(
      {},
      ...Object.values(sectioned.body.sections).map((section) => section.state),
    );
    assert.deepEqual(reconstructed, full.body.state);
    assert.deepEqual(
      sectioned.body.sections.schedule.state.administrativeWorkloadNorms,
      full.body.state.administrativeWorkloadNorms,
    );
    assert.deepEqual(
      sectioned.body.sections.schedule.state.administrativeWorkloadFacts,
      full.body.state.administrativeWorkloadFacts,
    );
    assert.deepEqual(sectioned.body.sections.shell.viewState, full.body.viewState);
    assert.deepEqual(sectioned.body.revision, full.body.revision);
  });

  it("serves a shell at least 70 percent smaller without mutating revision", async () => {
    const before = await request(`/api/state/revision?projectId=${projectId}`);
    const full = await request(`/api/state?projectId=${projectId}`);
    const shell = await request(`/api/state?projectId=${projectId}&sections=shell`);
    const after = await request(`/api/state/revision?projectId=${projectId}`);

    assert.equal(shell.status, 200);
    assert.ok(Buffer.byteLength(shell.text) < Buffer.byteLength(full.text) * 0.3);
    assert.equal(shell.body.sections.shell.state.projectName, "Sectioned large project");
    assert.deepEqual(after.body.revision, before.body.revision);
  });

  it("normalizes section cache identity and preserves both route mounts", async () => {
    const first = await request(`/api/state?projectId=${projectId}&sections=shell,catalog`);
    const reordered = await request(`/api/state?projectId=${projectId}&sections=catalog,shell`);
    const gant = await request(`/gant/api/state?projectId=${projectId}&sections=shell,catalog`);
    const full = await request(`/api/state?projectId=${projectId}`);

    assert.equal(first.headers.get("etag"), reordered.headers.get("etag"));
    assert.notEqual(first.headers.get("etag"), full.headers.get("etag"));
    assert.deepEqual(gant.body, first.body);
  });

  it("fails closed for unsupported sections", async () => {
    const response = await request(`/api/state?projectId=${projectId}&sections=shell,secrets`);
    assert.equal(response.status, 400);
    assert.equal(response.body.code, "STATE_SECTIONS_INVALID");
  });

  it("reads only requested tables and invokes a deduplicated section loader once", async () => {
    const focusedFixture = { ...createFixture(), tasksData: createFixture().tasksData.slice(0, 2) };

    saveProjectState(focusedFixture, "qa-shell-read-scope");
    preparedStatements.length = 0;
    const shell = await request("/api/state?projectId=qa-shell-read-scope&sections=shell");
    assert.equal(shell.status, 200);
    assert.equal(preparedStatements.some((sql) => /\bFROM\s+tasks\b/i.test(sql)), false);
    assert.equal(preparedStatements.some((sql) => /\bFROM\s+assignments\b/i.test(sql)), false);
    assert.equal(preparedStatements.some((sql) => /\bFROM\s+resource_payments\b/i.test(sql)), false);
    assert.equal(preparedStatements.some((sql) => /\bFROM\s+reporting_periods\b/i.test(sql)), false);

    saveProjectState(focusedFixture, "qa-schedule-read-scope");
    preparedStatements.length = 0;
    const schedule = await request(
      "/api/state?projectId=qa-schedule-read-scope&sections=schedule,schedule",
    );
    assert.equal(schedule.status, 200);
    assert.equal(
      preparedStatements.filter((sql) => /\bFROM\s+tasks\b/i.test(sql)).length,
      1,
    );
    assert.equal(preparedStatements.some((sql) => /\bFROM\s+resource_payments\b/i.test(sql)), false);
    assert.equal(preparedStatements.some((sql) => /\bFROM\s+project_import_history\b/i.test(sql)), false);
    assert.equal(preparedStatements.some((sql) => /\bFROM\s+service_expenses\b/i.test(sql)), false);
    assert.equal(preparedStatements.some((sql) => /\bFROM\s+reporting_periods\b/i.test(sql)), false);

    saveProjectState(focusedFixture, "qa-budget-read-scope");
    preparedStatements.length = 0;
    const budget = await request("/api/state?projectId=qa-budget-read-scope&sections=budget");
    assert.equal(budget.status, 200);
    assert.equal(preparedStatements.some((sql) => /\bFROM\s+tasks\b/i.test(sql)), false);
    assert.equal(preparedStatements.some((sql) => /\bFROM\s+assignments\b/i.test(sql)), false);
  });

  it("reports deterministic Server-Timing phases on cache miss and hit", async () => {
    saveProjectState({ ...createFixture(), tasksData: [] }, "qa-state-timing");
    const miss = await request("/api/state?projectId=qa-state-timing&sections=shell");
    const missTiming = miss.headers.get("server-timing") ?? "";
    for (const phase of ["metadata", "sqlite", "normalize", "stringify", "total"]) {
      assert.match(missTiming, new RegExp(`(?:^|, )${phase};dur=\\d+(?:\\.\\d+)?`));
    }
    assert.match(missTiming, /cache;desc="miss";dur=\d+(?:\.\d+)?/);
    assert.match(missTiming, /shell;dur=\d+(?:\.\d+)?/);

    const hit = await request("/api/state?projectId=qa-state-timing&sections=shell");
    assert.match(hit.headers.get("server-timing") ?? "", /cache;desc="hit";dur=\d+(?:\.\d+)?/);
    assert.deepEqual(hit.body, miss.body);
  });
});
