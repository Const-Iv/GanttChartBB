import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import fs from "node:fs";
import { execFileSync } from "node:child_process";
import path from "node:path";

const require = createRequire(import.meta.url);
const tmpRoot = path.resolve("tmp");
fs.mkdirSync(tmpRoot, { recursive: true });
const runDir = fs.mkdtempSync(path.join(tmpRoot, "qa-work-estimates-"));
const dbPath = path.join(runDir, "state.sqlite");
process.env.DB_PATH = dbPath;
process.env.FRONTEND_ORIGIN = "*";
const Database = require("better-sqlite3");
const { initDb, loadProjectState, saveProjectState, exportProjectWorkspace, restoreProjectWorkspace } = require("../../src/db");
const { createApp } = require("../../src/index");
let server;
let baseUrl;
const norm = { id: "norm", taskTypeId: "check", unitCount: 1, unitName: "задание", minutesPerUnit: 2 };
const task = (id, patch = {}) => ({ id, name: id, startDate: "2026-09-09T12:00:00.000Z", duration: 1,
  dependencies: [], status: "todo", groupId: "group", parentId: null, isParent: false, isCollapsed: false,
  level: 0, order: 0, progress: 0, taskTypeId: "check", workUnits: 1, ...patch });
const state = tasksData => ({ projectName: "QA work estimates", projectStartDate: "2026-09-09T12:00:00.000Z",
  tasksData, groups: [{ id: "group", name: "Group", color: "#000", order: 0 }], roles: [],
  taskTypes: [{ id: "check", name: "Check", preferredRoleIds: [], defaultUnits: 1 }], workNorms: [norm],
  resources: [], assignments: [], resourceCalendars: [] });
const fetchJson = async (route, method = "GET", body) => {
  const response = await fetch(baseUrl + route, { method, headers: { "content-type": "application/json" },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
  return { status: response.status, body: await response.json() };
};

before(() => {
  initDb();
  server = createApp().listen(0);
  baseUrl = `http://127.0.0.1:${server.address().port}`;
});
after(async () => {
  await new Promise((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
  for (const suffix of ["", "-wal", "-shm"]) if (fs.existsSync(dbPath + suffix)) fs.unlinkSync(dbPath + suffix);
  fs.rmdirSync(runDir);
});

test("full save and both API mounts preserve source, independent remaining work and exact segment minutes", async () => {
  const input = task("manual", { work: 0.7, workPlan: { source: "manual" }, remainingHours: 1 / 30, remainingUnits: 0.5,
    plannedDailyHours: { "2026-09-09": 1 / 30 }, segments: [{ id: "s", startDate: "2026-09-09T12:00:00.000Z",
      duration: 1, status: "in-progress", loadHours: 1 / 30, unitCount: 0.5, remainingHours: 1 / 120 }] });
  for (const mount of ["/api", "/gant/api"]) {
    const projectId = mount === "/api" ? "qa-work-a" : "qa-work-b";
    assert.equal((await fetchJson(`${mount}/state?projectId=${projectId}`, "PUT", state([input]))).status, 200);
    const response = await fetchJson(`${mount}/state?projectId=${projectId}`);
    assert.equal(response.status, 200);
    const saved = response.body.state.tasksData[0];
    for (const key of ["work", "workUnits", "workPlan", "remainingHours", "remainingUnits", "plannedDailyHours", "segments"]) {
      assert.deepEqual(saved[key], input[key], key);
    }
    const secondRead = await fetchJson(`${mount}/state?projectId=${projectId}`);
    assert.deepEqual(secondRead.body.revision, response.body.revision);
  }
});

test("constraint provenance survives both mounts, PATCH, workspace transfer and reload", async () => {
  for (const mount of ["/api", "/gant/api"]) {
    const projectId = `qa-constraint-${mount === "/api" ? "a" : "b"}`;
    const input = task("event", { constraintType: "MSO", constraintDate: "2026-09-09T12:00:00.000Z",
      constraintMetadata: { version: 1, kind: "external", origin: "owner", reason: "Мероприятие" } });
    assert.equal((await fetchJson(`${mount}/state?projectId=${projectId}`, "PUT", state([input]))).status, 200);
    const initial = await fetchJson(`${mount}/state?projectId=${projectId}`);
    assert.deepEqual(initial.body.state.tasksData[0].constraintMetadata, input.constraintMetadata);
    const update = { ...initial.body.state.tasksData[0], name: "Renamed event" };
    const patch = { project: { name: initial.body.state.projectName, startDate: initial.body.state.projectStartDate },
      write: { changeId: `constraint-${projectId}`, baseProjectRevision: initial.body.revision.projectRevision, businessTouched: true },
      changes: { tasks: { upsert: [update] } } };
    assert.equal((await fetchJson(`${mount}/state?projectId=${projectId}`, "PATCH", patch)).status, 200);
    assert.deepEqual((await fetchJson(`${mount}/state?projectId=${projectId}`)).body.state.tasksData[0].constraintMetadata, input.constraintMetadata);
    restoreProjectWorkspace(exportProjectWorkspace(projectId), `${projectId}-copy`);
    assert.deepEqual(loadProjectState(`${projectId}-copy`).tasksData[0].constraintMetadata, input.constraintMetadata);
  }
});

test("prepared legacy operation applies once at its revision and rolls back only its exact result", async () => {
  const { prepareConstraintReconciliation, prepareConstraintRollback } = require("../../src/lib/prepareConstraintReconciliation");
  const projectId = "qa-constraint-operation";
  saveProjectState(state([task("old", { constraintType: "MSO", constraintDate: "2026-08-03T12:00:00.000Z" })]), projectId);
  const route = `/api/state?projectId=${projectId}`;
  const initial = (await fetchJson(route)).body;
  const bundle = prepareConstraintReconciliation({ projectId, revision: initial.revision.projectRevision, snapshot: initial.state,
    manifest: { projectId, revision: initial.revision, rows: initial.state.tasksData }, exceptions: [] });
  const result = await fetchJson(route, "PATCH", bundle.patch);
  assert.equal(result.status, 200, JSON.stringify(result.body));
  const applied = (await fetchJson(route)).body;
  assert.deepEqual(applied.state, bundle.expectedAfterSnapshot);
  assert.equal((await fetchJson(route, "PATCH", bundle.patch)).status, 200);
  assert.equal((await fetchJson(route)).body.revision.projectRevision, applied.revision.projectRevision);
  const rollback = prepareConstraintRollback({ bundle, projectId, revision: applied.revision.projectRevision, snapshot: applied.state });
  assert.equal((await fetchJson(route, "PATCH", rollback)).status, 200);
  assert.deepEqual((await fetchJson(route)).body.state, initial.state);
});

test("norm snapshots and unresolved historical estimates survive reload and workspace transfer", () => {
  const initial = state([task("norm", { work: 1 / 30, workPlan: { source: "norm", norm } }),
    task("unconfirmed", { work: 0.7 }), task("absent", { work: undefined, plannedDailyHours: { "2026-09-09": 0.7 } })]);
  saveProjectState(initial, "qa-work-history");
  const loaded = loadProjectState("qa-work-history");
  const byId = new Map(loaded.tasksData.map(task => [task.id, task]));
  assert.equal(byId.get("norm").work, 1 / 30);
  assert.deepEqual(byId.get("norm").workPlan, initial.tasksData[0].workPlan);
  assert.equal(byId.get("unconfirmed").work, 0.7);
  assert.equal(byId.get("unconfirmed").workPlan, undefined);
  assert.equal(byId.get("absent").work, undefined);
  const workspace = exportProjectWorkspace("qa-work-history");
  restoreProjectWorkspace(workspace, "qa-work-copy");
  const transferred = loadProjectState("qa-work-copy");
  assert.deepEqual(transferred.tasksData, loaded.tasksData);
  assert.deepEqual(loadProjectState("qa-work-history").tasksData, loaded.tasksData);
});

test("PATCH persists a manual zero and validates metadata atomically through either alias", async () => {
  for (const mount of ["/api", "/gant/api"]) {
    const projectId = mount === "/api" ? "qa-work-patch-a" : "qa-work-patch-b";
    saveProjectState(state([task("edit", { work: 0.7 })]), projectId);
    const original = await fetchJson(`${mount}/state?projectId=${projectId}`);
    const input = { ...original.body.state.tasksData[0], work: 0, workPlan: { source: "manual" }, remainingHours: 0 };
    const patch = { project: { name: original.body.state.projectName, startDate: original.body.state.projectStartDate },
      write: { changeId: `zero-${projectId}`, baseProjectRevision: original.body.revision.projectRevision, businessTouched: true },
      changes: { tasks: { upsert: [input] } } };
    assert.equal((await fetchJson(`${mount}/state?projectId=${projectId}`, "PATCH", patch)).status, 200);
    const updated = await fetchJson(`${mount}/state?projectId=${projectId}`);
    assert.equal(updated.body.state.tasksData[0].work, 0);
    assert.deepEqual(updated.body.state.tasksData[0].workPlan, { source: "manual" });
    assert.equal(updated.body.state.tasksData[0].remainingHours, 0);
    const bad = { ...patch, write: { ...patch.write, changeId: `bad-${projectId}`, baseProjectRevision: updated.body.revision.projectRevision },
      changes: { tasks: { upsert: [{ ...input, remainingHours: -1 }] } } };
    const rejected = await fetchJson(`${mount}/state?projectId=${projectId}`, "PATCH", bad);
    assert.equal(rejected.status, 422);
    assert.equal(rejected.body.code, "TASK_WORK_INVALID");
    assert.deepEqual((await fetchJson(`${mount}/state?projectId=${projectId}`)).body, updated.body);
  }
});

test("migration is additive and repeat initialization does not infer historical provenance", () => {
  const beforeState = loadProjectState("qa-work-history");
  initDb();
  assert.deepEqual(loadProjectState("qa-work-history"), beforeState);
  const db = new Database(dbPath, { readonly: true });
  try {
    const row = db.prepare("SELECT work, work_plan, remaining_hours, remaining_units FROM tasks WHERE project_id = ? AND id = ?")
      .get("qa-work-history", "unconfirmed");
    assert.deepEqual(row, { work: 0.7, work_plan: "null", remaining_hours: null, remaining_units: null });
    assert.ok(db.prepare("SELECT id FROM schema_migrations WHERE id = ?").get("20260907_task_work_planning"));
  } finally { db.close(); }
});


test("fact writes reconcile status through full save and PATCH without changing progress or facts", async () => {
  const projectId = "qa-status-reconciliation";
  const initial = state([task("started", { work: 10, progress: 0 })]);
  initial.resources = [{ id: "worker", firstName: "Worker", lastName: "QA", roleId: null, color: "#000", maxUnits: 40, hourlyRate: 10 }];
  initial.assignments = [{ taskId: "started", resourceId: "worker", units: 40, actualHours: 1, actualDaily: { "2026-09-08": 1 } }];
  saveProjectState(initial, projectId);
  let response = await fetchJson(`/api/state?projectId=${projectId}`);
  assert.equal(response.body.state.tasksData[0].status, "in-progress");
  assert.equal(response.body.state.tasksData[0].progress, 0);
  saveProjectState(response.body.state, projectId);
  assert.equal(loadProjectState(projectId).tasksData[0].status, "in-progress");
  response = await fetchJson(`/api/state?projectId=${projectId}`);
  const input = { ...response.body.state.tasksData[0], status: "todo", remainingHours: 12 };
  const write = { changeId: "qa-auto-status", baseProjectRevision: response.body.revision.projectRevision, businessTouched: true };
  const patch = { project: { name: initial.projectName, startDate: initial.projectStartDate }, write, changes: { tasks: { upsert: [input] } } };
  assert.equal((await fetchJson(`/api/state?projectId=${projectId}`, "PATCH", patch)).status, 200);
  const first = (await fetchJson(`/api/state?projectId=${projectId}`)).body;
  assert.equal(first.state.tasksData[0].status, "in-progress");
  assert.equal(first.state.tasksData[0].remainingHours, 12);
  assert.deepEqual(first.state.assignments, response.body.state.assignments);
  assert.equal((await fetchJson(`/api/state?projectId=${projectId}`, "PATCH", patch)).status, 200);
  assert.deepEqual((await fetchJson(`/api/state?projectId=${projectId}`)).body, first);
});

test("explicit completed zero survives PATCH and reload without changing facts or completion", async () => {
  const { confirmCompletedZeroActualHours, calculatePeriodForecast } = require("../../src/lib/periodForecast");
  const projectId = "qa-confirmed-zero";
  saveProjectState(state([task("completed-zero", { status: "done", progress: 100, work: 10 })]), projectId);
  const route = `/api/state?projectId=${projectId}`;
  const input = (await fetchJson(route)).body;
  const request = { freezeMode: "boundary", freezeBoundary: "2026-09-09" };
  const forecast = snapshot => calculatePeriodForecast({ source: snapshot, request, startDate: "2026-09-01", endDate: "2026-09-30" });
  assert.ok(forecast(input.state).issues.some(row => row.code === "consumed_work_without_actual_cost"));
  const confirmed = confirmCompletedZeroActualHours({ snapshot: input.state, request,
    taskIds: ["completed-zero"], confirmedAt: "2026-09-10T07:00:00Z" });
  const patch = { project: { name: input.state.projectName, startDate: input.state.projectStartDate },
    write: { changeId: "confirmed-zero", baseProjectRevision: input.revision.projectRevision, businessTouched: true },
    changes: { tasks: { upsert: confirmed.tasksData } } };
  const result = await fetchJson(route, "PATCH", patch);
  assert.equal(result.status, 200, JSON.stringify(result.body));
  const loaded = (await fetchJson(route)).body;
  assert.deepEqual(loaded.state, confirmed);
  assert.equal(forecast(loaded.state).issues.some(row => row.code === "consumed_work_without_actual_cost"), false);
  assert.deepEqual(forecast(loaded.state).actual, forecast(input.state).actual);
  assert.deepEqual(forecast(loaded.state).planned, forecast(input.state).planned);
  assert.equal((await fetchJson(route, "PATCH", patch)).status, 200);
  assert.deepEqual((await fetchJson(route)).body, loaded);
  const invalidTask = structuredClone(confirmed.tasksData[0]);
  invalidTask.planningHistory.acceptedIssues[0].code = "unknown_confirmation";
  assert.equal((await fetchJson(route, "PATCH", { ...patch,
    write: { ...patch.write, changeId: "invalid-zero-code", baseProjectRevision: loaded.revision.projectRevision },
    changes: { tasks: { upsert: [invalidTask] } } })).status, 422);
  assert.deepEqual((await fetchJson(route)).body, loaded);
});

test("exact historical acceptance survives API reload and another period, but material edits reopen it", async () => {
  const projectId = "qa-accepted-history";
  saveProjectState(state([task("completed", { status: "done", work: 10, plannedDailyHours: { "2026-08-01": 12 } })]), projectId);
  const { preparePlanningDataReconciliation } = require("../../src/lib/planningDataReconciliation");
  const { buildPeriodWorkLedger } = require("../../src/lib/periodWorkLedger");
  const dates = require("../../src/periodPlans");
  const options = { getWorkingDateKeys: dates.getTaskWorkingDateKeys, getSegmentWorkingDateKeys: dates.getTaskSegmentWorkingDateKeys,
    request: { freezeMode: "boundary", freezeBoundary: "2026-09-09" } };
  const input = (await fetchJson(`/api/state?projectId=${projectId}`)).body;
  const prepared = preparePlanningDataReconciliation({ ...options, projectId, revision: input.revision.projectRevision,
    snapshot: input.state, acceptedAt: "2026-09-08T12:00:00Z" });
  assert.equal(prepared.summary.acceptedHistory, 1);
  assert.deepEqual(prepared.beforeTasks, input.state.tasksData);
  assert.equal((await fetchJson(`/gant/api/state?projectId=${projectId}`, "PATCH", prepared.patch)).status, 200);
  const loaded = (await fetchJson(`/api/state?projectId=${projectId}`)).body;
  const taskAfter = loaded.state.tasksData[0];
  const { planningHistory, ...dataAfter } = taskAfter;
  assert.ok(planningHistory.acceptedIssues[0].fingerprint);
  assert.deepEqual(dataAfter, input.state.tasksData[0]);
  const check = snapshot => buildPeriodWorkLedger({ ...options, request: { freezeMode: "boundary", freezeBoundary: "2026-10-01" }, snapshot });
  assert.equal(check(loaded.state).issues.length, 0);
  assert.equal(check(loaded.state).acceptedIssues.length, 1);
  restoreProjectWorkspace(exportProjectWorkspace(projectId), "qa-history-copy");
  assert.deepEqual(loadProjectState("qa-history-copy").tasksData, loadProjectState(projectId).tasksData);
  const again = preparePlanningDataReconciliation({ ...options, projectId, revision: loaded.revision.projectRevision,
    snapshot: loaded.state, acceptedAt: "2026-09-09T12:00:00Z" });
  assert.deepEqual(again.changedTaskIds, []);
  taskAfter.name = "Only a new name";
  assert.equal(check(loaded.state).issues.length, 0);
  taskAfter.work = 11;
  assert.equal(check(loaded.state).issues[0].code, "historical_work_profile");
  taskAfter.status = "in-progress";
  const reopened = check(loaded.state);
  assert.equal(reopened.acceptedIssues.length, 0);
  assert.equal(reopened.consistent, false);
  assert.equal((await fetchJson(`/api/state?projectId=${projectId}`, "PATCH", { ...prepared.patch,
    write: { ...prepared.patch.write, changeId: "stale-history" } })).status, 409);
});

test("selected dates survive older writes, guarded moves have one atomic receipt and preserve later edits", async () => {
  const pid = "qa-manual-move-guard";
  const route = "/api/state?projectId=" + pid;
  const before = state([task("a"), task("b")]);
  await fetchJson(route, "PUT", before);
  const initial = (await fetchJson(route)).body;
  const id = "manual-move-" + crypto.randomUUID();
  const assignedDays = { units: { person: 100 }, hours: { "2026-12-18": {person:2} } };
  const patch = { project: { name: before.projectName, startDate: before.projectStartDate },
    write: { changeId: id, baseProjectRevision: initial.revision.projectRevision },
    changes: { tasks: { upsert: initial.state.tasksData.map(t => ({ ...t, manualStartDay: "2026-12-18", planningHistory: {version:1,assignedDays} })) } } };
  const lookup = id => fetchJson("/gant/api/state/manual-move/" + id + "?projectId=" + pid);
  assert.equal((await lookup(id)).body.outcome, "unknown");
  assert.equal((await fetchJson(route, "PATCH", patch)).status, 200);
  assert.equal((await lookup(id)).body.outcome, "saved");
  const close = key => fetchJson("/gant/api/state/manual-move/"+key+"/close?projectId="+pid,"POST",{});
  assert.equal((await close(id)).body.outcome,"saved");
  const undelivered="manual-move-"+crypto.randomUUID();
  assert.equal((await close(undelivered)).body.outcome,"closed");
  assert.equal((await close(undelivered)).body.outcome,"closed");
  const closedPatch=await fetchJson(route,"PATCH",{...patch,write:{...patch.write,changeId:undelivered}});
  assert.equal(closedPatch.status,409);
  assert.equal(closedPatch.body.code,"MANUAL_MOVE_CLOSED");
  const after = (await fetchJson(route)).body;
  assert.deepEqual(after.state.tasksData.map(t=>t.manualStartDay), ["2026-12-18","2026-12-18"]);
  const legacy = { ...after.state.tasksData[0], name: "later" };
  delete legacy.manualStartDay;
  delete legacy.planningHistory;
  assert.equal((await fetchJson(route,"PATCH",{ ...patch, write:{changeId:"rename",baseProjectRevision:after.revision.projectRevision},
    changes:{tasks:{upsert:[legacy]}} })).status,200);
  assert.equal((await fetchJson(route,"PATCH",patch)).body.replayed,true);
  const rejected = "manual-move-" + crypto.randomUUID();
  assert.equal((await fetchJson(route,"PATCH",{...patch,write:{...patch.write,changeId:rejected}})).status,409);
  assert.equal((await lookup(rejected)).body.outcome,"rejected");
  assert.equal((await close(rejected)).body.outcome,"closed");
  const replacement=await fetchJson(route,"PATCH",{...patch,write:{changeId:"manual-move-"+crypto.randomUUID(),
    replacesManualMoveId:rejected,baseProjectRevision:(await fetchJson(route)).body.revision.projectRevision}});
  assert.equal(replacement.status,409);
  assert.equal(replacement.body.code,"MANUAL_MOVE_CLOSED");
  assert.equal((await fetchJson(route)).body.state.tasksData[0].name,"later");
  assert.equal((await fetchJson(route,"PUT",{...before,tasksData:[legacy,before.tasksData[1]]})).status,200);
  const legacyState = (await fetchJson(route)).body.state;
  assert.equal(legacyState.tasksData[0].manualStartDay,"2026-12-18");
  assert.deepEqual(legacyState.tasksData[0].planningHistory.assignedDays,assignedDays);
  restoreProjectWorkspace(exportProjectWorkspace(pid), pid + "-copy");
  assert.deepEqual(loadProjectState(pid+"-copy").tasksData,loadProjectState(pid).tasksData);
  const firstConflict="manual-move-"+crypto.randomUUID();
  assert.equal((await fetchJson(route,"PATCH",{...patch,write:{...patch.write,changeId:firstConflict}})).status,409);
  const retryId="manual-move-"+crypto.randomUUID();
  const revision=(await fetchJson(route)).body.revision.projectRevision;
  const retry={...patch,write:{changeId:retryId,replacesManualMoveId:firstConflict,baseProjectRevision:revision},
    changes:{tasks:{upsert:[legacyState.tasksData[0]]}}};
  assert.equal((await fetchJson(route,"PATCH",retry)).status,200);
  assert.equal((await lookup(firstConflict)).body.outcome,"closed");
  assert.equal((await lookup(retryId)).body.outcome,"saved");
  assert.equal((await fetchJson(route,"PATCH",retry)).body.replayed,true);
  assert.equal((await fetchJson(route,"PATCH",{...retry,write:{...retry.write,changeId:"manual-move-"+crypto.randomUUID()}})).body.code,"MANUAL_MOVE_CLOSED");
  const invalidId = "manual-move-" + crypto.randomUUID();
  const invalid = {...patch, write:{changeId:invalidId,baseProjectRevision:(await fetchJson(route)).body.revision.projectRevision},
    changes:{tasks:{upsert:[{...legacyState.tasksData[0],name:"must-rollback"}, {...legacyState.tasksData[1],
      planningHistory:{version:1,assignedDays:{units:{},hours:{"2026-12-18":{person:-1}}}}}]}}};
  assert.equal((await fetchJson(route,"PATCH",invalid)).status,422);
  assert.equal((await lookup(invalidId)).body.outcome,"rejected");
  assert.equal((await fetchJson(route)).body.state.tasksData[0].name,"later");
  assert.equal((await fetchJson(route,"PUT",{...before,tasksData:[{...legacy,manualStartDay:null},before.tasksData[1]]})).status,200);
  assert.equal((await fetchJson(route)).body.state.tasksData[0].manualStartDay,null);
});

test("an isolated pre-migration SQLite backup restores the original schema and tasks", async () => {
  const pid = "qa-migration-fixture";
  saveProjectState(state([task("legacy")]),pid);
  const oldPath = path.join(runDir,"older.sqlite");
  const source = new Database(dbPath,{readonly:true});
  await source.backup(oldPath);
  source.close();
  const older = new Database(oldPath);
  older.exec("ALTER TABLE tasks DROP COLUMN manual_start_day");
  older.prepare("DELETE FROM schema_migrations WHERE id = ?").run("20261203_task_manual_start_day");
  const backupPath = path.join(runDir,"before-migration.sqlite");
  await older.backup(backupPath);
  older.close();
  execFileSync(process.execPath, ["-e", "require('./backend/src/db').initDb()"], {
    cwd:process.cwd(),env:{...process.env,DB_PATH:oldPath,DB_AUTO_MIGRATE:"1",DB_STRICT_SCHEMA:"0"},
  });
  const upgraded = new Database(oldPath);
  assert.equal(upgraded.prepare("SELECT manual_start_day FROM tasks WHERE project_id=? AND id=?").get(pid,"legacy").manual_start_day,null);
  upgraded.prepare("UPDATE tasks SET manual_start_day=? WHERE project_id=? AND id=?").run("2026-12-18",pid,"legacy");
  upgraded.close();
  const restoredPath = path.join(runDir,"restored.sqlite");
  fs.copyFileSync(backupPath,restoredPath,fs.constants.COPYFILE_EXCL);
  const restored = new Database(restoredPath,{readonly:true});
  assert.equal(restored.prepare("PRAGMA integrity_check").pluck().get(),"ok");
  assert.equal(restored.pragma("table_info(tasks)").some(c=>c.name==="manual_start_day"),false);
  assert.equal(restored.prepare("SELECT name FROM tasks WHERE project_id=? AND id=?").pluck().get(pid,"legacy"),"legacy");
  restored.close();
  for (const fixture of [oldPath,backupPath,restoredPath]) {
    for (const suffix of ["","-wal","-shm"]) fs.rmSync(fixture+suffix,{force:true});
  }
});
