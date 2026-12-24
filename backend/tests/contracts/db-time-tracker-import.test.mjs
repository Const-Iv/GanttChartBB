import { after, before, describe, it } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import fs from "node:fs";
import path from "node:path";
import { randomUUID } from "node:crypto";

const require = createRequire(import.meta.url);
const Database = require("better-sqlite3");
const qaDir = path.resolve(process.cwd(), "tmp", `qa-time-tracker-${randomUUID()}`);
fs.mkdirSync(qaDir, { recursive: true });
process.env.DB_PATH = path.join(qaDir, "state.sqlite");
const { initDb, saveProjectState, loadProjectState, applyProjectChanges, getProjectStateMetadata } = require("../../src/db");
const { applyTimeTrackerHistoryMigration } = require("../../src/timeTrackerHistoryMigration");
const { reconcileTimeTrackerImport, timeTrackerGroupId } = require("../../src/timeTrackerImport");
const { getTimeTrackerImportDelta, validateTimeTrackerImportTransition } = require("../../src/timeTrackerImportValidation");
const { stableStringify } = require("../../src/importRollback");
const { calculatePeriodCosts } = require("../../src/lib/periodCosts");
const DAY = "2026-08-03";
const rawReport = (count = 60) => ({
  source: "time-tracker", companyId: "company", companyTimezone: "UTC", projectId: "external-project", projectName: "External", from: DAY, to: DAY, countedSeconds: count, complete: true,
  rows: count ? [{ projectId: "external-project", projectName: "External", memberId: "member", memberName: "Иван", memberEmail: "ivan@example.org", taskId: "external-task", taskName: "Task", date: DAY, seconds: count, sources: [{ id: "segment", sourceId: "ledger", originalStartSec: Date.parse(`${DAY}T10:00:00Z`) / 1000, originalEndSec: Date.parse(`${DAY}T10:00:00Z`) / 1000 + count, startSec: Date.parse(`${DAY}T10:00:00Z`) / 1000, endSec: Date.parse(`${DAY}T10:00:00Z`) / 1000 + count, seconds: count, timeSource: "tracked", platformOrigin: "macos" }] }] : [],
});
const base = {
  projectName: "TT QA", projectStartDate: "2026-08-01T12:00:00.000Z",
  tasksData: [{ id: "task-1", name: "Task", startDate: `${DAY}T12:00:00.000Z`, duration: 1, dependencies: [], status: "todo", groupId: "g", parentId: null, isParent: false, isMilestone: false, isCollapsed: false, level: 0, order: 0, taskTypeId: null, work: 1, assignedResources: ["resource-1"], constraintType: "ASAP", constraintDate: null, progress: 0, actualStart: null, actualFinish: null, breakDates: [], manualWorkingDates: [], plannedDailyHours: { [DAY]: 1 }, segments: [], isCritical: false }],
  groups: [{ id: "g", name: "Group", color: "#111111", isCollapsed: false, order: 0 }], roles: [], taskTypes: [], workNorms: [], epicTemplates: [],
  resources: [{ id: "resource-1", firstName: "Иван", lastName: "Тест", aliases: [], roleId: null, color: "#ffd200", maxUnits: 40, hourlyRate: 10, isActive: true }],
  resourceRates: [], resourceLoads: [], resourcePayments: [], serviceExpenses: [], assignments: [{ taskId: "task-1", resourceId: "resource-1", units: 80, actualHours: 0 }], resourceCalendars: [], reportingPeriods: [], weeklyProfile: null, weeklyReportHistory: [], weeklyReportLineConfig: [], importHistory: [], administrativeWorkloadNorms: [], administrativeWorkloadFacts: [],
};
const setup = () => { const id = `tt-${randomUUID()}`; saveProjectState(base, id); return id; };
const prepare = (id, count = 60, admin = false) => {
  const beforeState = loadProjectState(id);
  const result = reconcileTimeTrackerImport({ report: rawReport(count), assignments: beforeState.assignments, administrativeWorkloadFacts: beforeState.administrativeWorkloadFacts, mappings: [{ groupId: timeTrackerGroupId("member", "external-task"), include: true, resourceId: "resource-1", targetTaskId: admin ? null : "task-1", ...(admin ? { administrativeCategory: "daily" } : {}) }], sourceHash: "hash", importedAt: "2026-08-12T10:00:00Z", batchId: "batch", taskIds: ["task-1"], resourceIds: ["resource-1"] });
  assert.equal(result.changed, true);
  const afterState = { ...beforeState, assignments: result.assignments, administrativeWorkloadFacts: result.administrativeWorkloadFacts };
  const delta = getTimeTrackerImportDelta({ beforeState, afterState });
  const roundedHours = Math.round((delta.deltaSeconds / 3600 + Number.EPSILON) * 1e4) / 1e4;
  const entry = { id: `import-${randomUUID()}`, kind: "time-tracker", importedAt: "2026-08-12T10:00:00Z", sourceHash: "hash", sourceFileName: "Time Tracker API", previewHours: roundedHours, actualHours: roundedHours, previewAccruedAmount: delta.deltaAmount, actualAccruedAmount: delta.deltaAmount, previewPaidAmount: null, actualPaidAmount: null, rowReceipts: result.receipts, receiptSummary: result.receiptSummary };
  const removed = beforeState.administrativeWorkloadFacts.filter(fact => !result.administrativeWorkloadFacts.some(next => next.id === fact.id)).map(fact => fact.id);
  const payload = { write: { changeId: randomUUID(), baseProjectRevision: getProjectStateMetadata(id).projectRevision }, project: { name: beforeState.projectName, startDate: beforeState.projectStartDate }, changes: { assignments: { upsert: result.assignments }, administrativeWorkloadFacts: { upsert: result.administrativeWorkloadFacts, delete: removed } }, importOperation: { type: "apply", kind: "time-tracker", entry } };
  return { beforeState, afterState, payload, result, entry };
};
const apply = (id, count = 60, admin = false) => { const prepared = prepare(id, count, admin); return { ...prepared, ack: applyProjectChanges(prepared.payload, id) }; };
before(() => initDb());
after(() => fs.rmSync(qaDir, { recursive: true, force: true }));

describe("Time Tracker persisted transition proof", () => {
  it("keeps drafts scoped to owner, project and report without touching revisions", () => {
    const { personalHoursDrafts } = require("../../src/db");
    const project=setup();
    const before=getProjectStateMetadata(project);
    const key="time-doctor-"+"a".repeat(64);
    const draft={version:1,id:key,fileName:"review.csv",sourceHash:"a".repeat(64),decisions:[]};
    personalHoursDrafts(project,"owner",key,"save",draft);
    assert.deepEqual(personalHoursDrafts(project,"owner",key,"get"),draft);
    assert.deepEqual(personalHoursDrafts(project,"viewer",key,"list"),[]);
    assert.equal(personalHoursDrafts(setup(),"owner",key,"get"),null);
    assert.throws(()=>personalHoursDrafts(project,"owner",key,"save",{...draft,token:"test"}));
    personalHoursDrafts(project,"owner",key,"save",{...draft,pending:{entryId:"entry",revision:2,signature:"b".repeat(64)}});
    assert.throws(()=>personalHoursDrafts(project,"owner",key,"save",draft));
    personalHoursDrafts(project,"owner",key,"save",{...draft,rejectedEntryId:"entry"});
    personalHoursDrafts(project,"viewer",key,"clear");
    assert.equal(personalHoursDrafts(project,"owner",key,"list").length,1);
    personalHoursDrafts(project,"owner",key,"clear");
    assert.deepEqual(personalHoursDrafts(project,"owner",key,"list"),[]);
    assert.deepEqual(getProjectStateMetadata(project),before);
  });
  it("previews the actual transaction and rejects drift before committing", () => {
    const { previewHoursImport } = require("../../src/db");
    const id = setup();
    const { payload } = prepare(id);
    const before = loadProjectState(id);
    const review = previewHoursImport(payload, id);
    assert.equal(review.after.tasksData[0].status, "in-progress");
    assert.deepEqual(loadProjectState(id), before);
    payload.importOperation.reviewDigest = "wrong";
    assert.throws(() => applyProjectChanges(payload, id), { code: "IMPORT_REVIEW_CHANGED" });
    assert.deepEqual(loadProjectState(id), before);
    assert.equal(previewHoursImport(payload, id).digest, review.digest);
    payload.importOperation.reviewDigest = review.digest;
    assert.equal(applyProjectChanges(payload, id).projectRevision, review.revision);
    const saved = loadProjectState(id);
    review.after.importHistory[0].importedAt = saved.importHistory[0].importedAt;
    assert.deepEqual(saved, review.after);
    assert.equal(applyProjectChanges(payload, id).replayed, true);
  });

  for (const kind of ["time-doctor","time-tracker"]) it("guards "+kind+" against concurrent edits, lost response and rollback drift",()=>{
    const { previewHoursImport }=require("../../src/db");
    const id=setup();
    const makePayload=()=>{
      const {payload}=prepare(id);
      payload.write.changeId="reviewed-"+randomUUID();
      if(kind==="time-doctor"){
        const receipt={sourceRowId:"td:row-2",rowNumber:2,taskId:"task-1",resourceId:"resource-1",dateKey:DAY,seconds:60,status:"applied",operation:"append"};
        const row=payload.changes.assignments.upsert[0];
        row.actualProvenance={[DAY]:[{source:"time-doctor",sourceRowId:receipt.sourceRowId,sourceHash:"td",batchId:"td",seconds:60,operation:"append",importedAt:"2026-08-03T10:00:00.000Z",sourceFileName:"report.csv"}]};
        payload.importOperation={type:"apply",kind,entry:{...payload.importOperation.entry,kind,sourceHash:"td",rowReceipts:[receipt],receiptSummary:{sourceRowCount:1,appliedRowCount:1,duplicateRowCount:0,excludedRowCount:0,blockedRowCount:0,conflictRowCount:0,sourceSeconds:60,appliedSeconds:60,parity:"verified"}},rowReceipts:[receipt]};
      }
      return payload;
    };
    const stale=makePayload();
    stale.importOperation.reviewDigest=previewHoursImport(stale,id).digest;
    saveProjectState({...loadProjectState(id),projectName:"Edited"},id);
    const before=loadProjectState(id);
    assert.throws(()=>applyProjectChanges(stale,id),{code:"PROJECT_REVISION_CONFLICT"});
    assert.deepEqual(loadProjectState(id),before);
    const fresh=makePayload();
    const approved=previewHoursImport(fresh,id);
    fresh.importOperation.reviewDigest=approved.digest;
    applyProjectChanges(fresh,id);
    const saved=loadProjectState(id);
    approved.after.importHistory[0].importedAt=saved.importHistory[0].importedAt;
    assert.deepEqual(saved,approved.after);
    assert.equal(saved.importHistory.length,1);
    applyProjectChanges({write:{changeId:randomUUID(),baseProjectRevision:approved.revision},project:fresh.project,changes:{},
      importOperation:{type:"rollback",importId:fresh.importOperation.entry.id}},id);
    assert.deepEqual(loadProjectState(id).assignments,before.assignments);
    assert.deepEqual(loadProjectState(id).tasksData,before.tasksData);
  });
  for (const variant of ["implicit", "explicit", "already-started"]) it(`restores the pre-import task status on first-fact rollback: ${variant}`, () => {
    const id = setup();
    if (variant === "already-started") {
      const state = loadProjectState(id);
      saveProjectState({ ...state, tasksData: state.tasksData.map(task => ({ ...task, status: "in-progress" })) }, id);
    }
    const beforeTask = loadProjectState(id).tasksData[0];
    const imported = prepare(id);
    if (variant === "explicit") imported.payload.changes.tasks = { upsert: [beforeTask] };
    const acknowledgment = applyProjectChanges(imported.payload, id);
    assert.equal(loadProjectState(id).tasksData[0].status, "in-progress");
    applyProjectChanges({ write: { changeId: randomUUID(), baseProjectRevision: acknowledgment.projectRevision }, project: imported.payload.project, changes: {}, importOperation: { type: "rollback", importId: imported.entry.id } }, id);
    assert.deepEqual(loadProjectState(id).tasksData[0], beforeTask);
    assert.equal(loadProjectState(id).assignments[0].actualHours, 0);
  });

  it("preserves Time Tracker HTTP contract and proof rejection on both route mounts", async () => {
    const { createApp } = require("../../src/index");
    const server = createApp().listen(0, "127.0.0.1");
    await new Promise(resolve => server.once("listening", resolve));
    const origin = `http://127.0.0.1:${server.address().port}`;
    try {
      for (const prefix of ["/api", "/gant/api"]) {
        const id = setup();
        const prepared = prepare(id);
        const url = `${origin}${prefix}/state?projectId=${encodeURIComponent(id)}`;
        const applied = await fetch(url, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(prepared.payload) });
        assert.equal(applied.status, 200);
        const acknowledgment = await applied.json();
        const read = await fetch(url);
        assert.equal(read.status, 200);
        const persisted = await read.json();
        assert.equal(persisted.state.importHistory[0].kind, "time-tracker");
        assert.equal(persisted.state.importHistory[0].appliedRevision, acknowledgment.projectRevision);
        assert.deepEqual(persisted.state.importHistory[0].rowReceipts, prepared.entry.rowReceipts);
        const invalid = prepare(id, 61);
        invalid.entry.rowReceipts[0].deltaSeconds += 1;
        const rejected = await fetch(url, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(invalid.payload) });
        assert.equal(rejected.status, 422);
        assert.equal((await rejected.json()).code, "IMPORT_RECEIPT_INVALID");
        assert.equal(loadProjectState(id).importHistory.length, 1);
      }
    } finally {
      server.closeAllConnections();
      await new Promise(resolve => server.close(resolve));
    }
  });

  it("reports stale guarded preview before checking changed project metadata", () => {
    const id = setup();
    const prepared = prepare(id);
    applyProjectChanges({ write: { changeId: randomUUID(), baseProjectRevision: getProjectStateMetadata(id).projectRevision }, project: { name: "Renamed externally", startDate: base.projectStartDate }, changes: {} }, id);
    assert.throws(() => applyProjectChanges(prepared.payload, id), error => error.code === "PROJECT_REVISION_CONFLICT");
    assert.equal(loadProjectState(id).assignments[0].actualHours, 0);
    assert.equal(loadProjectState(id).projectName, "Renamed externally");
  });

  it("persists add/correction/remove with signed metric and reload, and repeats changeId once", () => {
    const id = setup();
    const first = apply(id);
    const repeated = applyProjectChanges(first.payload, id);
    assert.equal(repeated.projectRevision, first.ack.projectRevision);
    let state = loadProjectState(id);
    assert.equal(state.assignments[0].units, 80);
    assert.equal(state.assignments[0].actualProvenance[DAY][0].source, "time-tracker");
    assert.equal(state.importHistory[0].kind, "time-tracker");
    assert.equal(state.importHistory[0].rollbackAvailable, true);
    assert.equal(state.tasksData[0].status, "in-progress");
    const corrected = apply(id, 61);
    assert.equal(corrected.entry.actualAccruedAmount, 0);
    assert.equal(corrected.entry.receiptSummary.deltaSeconds, 1);
    const removed = apply(id, 0);
    assert.equal(removed.entry.actualHours, -0.0169);
    assert.equal(removed.entry.actualAccruedAmount, -0.17);
    state = loadProjectState(id);
    assert.equal(state.assignments[0].actualHours, 0);
    assert.equal(state.assignments[0].units, 80);
    assert.equal(state.importHistory[0].receiptSummary.removedRowCount, 1);
    assert.equal(state.importHistory.length, 3);
  });

  it("persists administrative add/update/remove and rolls back the latest TT import", () => {
    const id = setup();
    apply(id, 60, true);
    apply(id, 120, true);
    const removed = apply(id, 0, true);
    assert.equal(loadProjectState(id).administrativeWorkloadFacts.length, 0);
    applyProjectChanges({ write: { changeId: randomUUID(), baseProjectRevision: removed.ack.projectRevision }, project: removed.payload.project, changes: {}, importOperation: { type: "rollback", importId: removed.entry.id } }, id);
    const state = loadProjectState(id);
    assert.equal(state.administrativeWorkloadFacts[0].provenance[0].seconds, 120);
    assert.equal(state.importHistory.length, 2);
  });

  it("rejects stale revision and forged seconds/delta/source or hidden fact changes atomically", () => {
    for (const kind of ["stale", "delta", "source", "seconds", "hidden", "units", "task-name", "rate", "missing-removal"]) {
      const id = setup();
      if (kind === "missing-removal") apply(id);
      const prepared = prepare(id, kind === "missing-removal" ? 0 : 60);
      if (kind === "stale") prepared.payload.write.baseProjectRevision -= 1;
      if (kind === "delta") prepared.entry.rowReceipts[0].deltaSeconds += 1;
      if (kind === "source") prepared.payload.changes.assignments.upsert[0].actualProvenance[DAY][0].source = "time-doctor";
      if (kind === "seconds") prepared.entry.rowReceipts[0].seconds += 1;
      if (kind === "units") prepared.payload.changes.assignments.upsert[0].units = 100;
      if (kind === "hidden") { prepared.payload.changes.assignments.upsert[0].actualDaily["2026-08-04"] = 1; prepared.payload.changes.assignments.upsert[0].actualHours += 1; }
      if (kind === "task-name") prepared.payload.changes.tasks = { upsert: [{ ...prepared.beforeState.tasksData[0], name: "Smuggled" }] };
      if (kind === "rate") prepared.payload.changes.resources = { upsert: [{ ...prepared.beforeState.resources[0], hourlyRate: 999 }] };
      if (kind === "missing-removal") { prepared.entry.rowReceipts = []; prepared.entry.receiptSummary = { ...prepared.entry.receiptSummary, sourceRowCount: 0, appliedRowCount: 0, removedRowCount: 0, deltaSeconds: 0 }; }
      const fingerprint = stableStringify(loadProjectState(id));
      assert.throws(() => applyProjectChanges(prepared.payload, id), undefined, kind);
      assert.equal(stableStringify(loadProjectState(id)), fingerprint, kind);
    }
  });

  it("rejects fake duplicate proofs and mismatched cost/hour summaries", () => {
    const id = setup();
    const prepared = prepare(id);
    const invalid = structuredClone(prepared.entry);
    invalid.rowReceipts[0].status = "duplicate";
    invalid.rowReceipts[0].operation = "skip";
    invalid.rowReceipts[0].deltaSeconds = 0;
    assert.throws(() => validateTimeTrackerImportTransition({ entry: invalid, beforeState: prepared.beforeState, afterState: prepared.afterState }));
    for (const key of ["actualHours", "previewHours", "actualAccruedAmount", "previewAccruedAmount"]) {
      const entry = { ...prepared.entry, [key]: 999 };
      assert.throws(() => validateTimeTrackerImportTransition({ entry, beforeState: prepared.beforeState, afterState: prepared.afterState }), undefined, key);
    }
  });

  it("prevents Time Doctor from overwriting or summing an existing TT cell", () => {
    for (const operation of ["replace", "sum"]) {
      const id = setup();
      apply(id);
      const state = loadProjectState(id);
      const assignment = structuredClone(state.assignments[0]);
      const ref = { source: "time-doctor", sourceRowId: "td-forgery", seconds: 3600 };
      assignment.actualProvenance[DAY] = operation === "replace" ? [ref] : [...assignment.actualProvenance[DAY], ref];
      assignment.actualDaily[DAY] = operation === "replace" ? 1 : assignment.actualDaily[DAY] + 1;
      assignment.actualHours = assignment.actualDaily[DAY];
      const payload = { write: { changeId: randomUUID(), baseProjectRevision: getProjectStateMetadata(id).projectRevision }, project: { name: state.projectName, startDate: state.projectStartDate }, changes: { assignments: { upsert: [assignment] } }, importOperation: { type: "apply", kind: "time-doctor", entry: { id: randomUUID(), kind: "time-doctor", importedAt: "2026-08-12T10:00:00Z", previewHours: 1, actualHours: 1, previewAccruedAmount: 10, actualAccruedAmount: 10, previewPaidAmount: null, actualPaidAmount: null } } };
      assert.throws(() => applyProjectChanges(payload, id));
      assert.equal(stableStringify(loadProjectState(id)), stableStringify(state));
    }
  });

  it("materializes only referenced leaf tasks/resources and zero-unit actual assignments", () => {
    const id = setup();
    const prepared = prepare(id);
    const afterState = structuredClone(prepared.afterState);
    afterState.resources.push({ ...afterState.resources[0], id: "new-resource" });
    afterState.tasksData.push({ ...afterState.tasksData[0], id: "new-task", assignedResources: ["new-resource"] });
    const imported = afterState.assignments[0];
    afterState.assignments[0] = structuredClone(prepared.beforeState.assignments[0]);
    afterState.assignments.push({ ...imported, taskId: "new-task", resourceId: "new-resource", units: 0 });
    const entry = structuredClone(prepared.entry);
    entry.rowReceipts[0].taskId = "new-task";
    entry.rowReceipts[0].resourceId = "new-resource";
    assert.doesNotThrow(() => validateTimeTrackerImportTransition({ entry, beforeState: prepared.beforeState, afterState }));
    afterState.resources.push({ ...afterState.resources[0], id: "unreferenced" });
    assert.throws(() => validateTimeTrackerImportTransition({ entry, beforeState: prepared.beforeState, afterState }));
  });

  it("does not hide independent-rounding seconds as undated costs without complete TT proof", () => {
    const id = setup();
    const beforeState = loadProjectState(id);
    const report = rawReport(12909);
    const second = structuredClone(rawReport(102).rows[0]);
    second.date = "2026-08-04";
    second.sources[0].id = "second-segment";
    for (const key of ["startSec", "endSec", "originalStartSec", "originalEndSec"]) second.sources[0][key] += 86400;
    report.rows.push(second);
    report.to = second.date;
    report.countedSeconds += second.seconds;
    const result = reconcileTimeTrackerImport({ report, assignments: beforeState.assignments, administrativeWorkloadFacts: [], mappings: [{ groupId: timeTrackerGroupId("member", "external-task"), include: true, resourceId: "resource-1", targetTaskId: "task-1" }], sourceHash: "hash", importedAt: "2026-08-12T10:00:00Z", batchId: "batch", taskIds: ["task-1"], resourceIds: ["resource-1"] });
    const state = { ...beforeState, assignments: result.assignments };
    const calculate = () => calculatePeriodCosts({ snapshot: state, startDate: DAY, endDate: "2026-08-04" });
    assert.equal(result.assignments[0].actualHours, 3.61416667);
    assert.equal(calculate().issues.some(issue => issue.code === "undated_actual_hours"), false);
    delete state.assignments[0].actualProvenance[DAY][0].sourceSlices;
    assert.equal(calculate().issues.some(issue => issue.code === "undated_actual_hours"), true);
  });

  it("rejects unrelated zero-hour administrative additions and non-leaf targets", () => {
    const id = setup();
    const prepared = prepare(id);
    const afterState = structuredClone(prepared.afterState);
    afterState.administrativeWorkloadFacts.push({ id: "hidden-zero", resourceId: "resource-1", date: DAY, category: "daily", hours: 0, provenance: [] });
    assert.throws(() => validateTimeTrackerImportTransition({ entry: prepared.entry, beforeState: prepared.beforeState, afterState }));
    const beforeState = structuredClone(prepared.beforeState);
    const invalidAfter = structuredClone(prepared.afterState);
    beforeState.tasksData[0].isParent = true;
    invalidAfter.tasksData[0].isParent = true;
    assert.throws(() => validateTimeTrackerImportTransition({ entry: prepared.entry, beforeState, afterState: invalidAfter }));
  });
});

const legacy = () => {
  const db = new Database(":memory:");
  db.exec(`CREATE TABLE projects(id TEXT PRIMARY KEY); INSERT INTO projects VALUES('p');
    CREATE TABLE project_import_history(project_id TEXT NOT NULL,id TEXT NOT NULL,kind TEXT NOT NULL CHECK(kind IN ('time-doctor','payment-csv')),imported_at TEXT NOT NULL,source_hash TEXT,source_file_name TEXT,preview_hours REAL,actual_hours REAL,preview_accrued_amount REAL,actual_accrued_amount REAL,preview_paid_amount REAL,actual_paid_amount REAL,applied_revision INTEGER,receipt_json TEXT,receipt_summary_json TEXT,PRIMARY KEY(project_id,id),FOREIGN KEY(project_id) REFERENCES projects(id) ON DELETE CASCADE);
    CREATE INDEX idx_project_import_history_latest ON project_import_history(project_id, imported_at DESC, id DESC);
    CREATE UNIQUE INDEX uq_project_import_history_applied_revision ON project_import_history(project_id, applied_revision) WHERE applied_revision IS NOT NULL;
    CREATE INDEX idx_project_import_history_server_order ON project_import_history(project_id, applied_revision DESC, imported_at DESC, id DESC);
    CREATE TABLE project_import_rollbacks(project_id TEXT NOT NULL,import_id TEXT NOT NULL,applied_revision INTEGER NOT NULL,schema_version INTEGER NOT NULL,manifest_json TEXT NOT NULL,checksum TEXT NOT NULL,size_bytes INTEGER NOT NULL CHECK(size_bytes>=0),created_at TEXT NOT NULL,PRIMARY KEY(project_id,import_id),UNIQUE(project_id,applied_revision),FOREIGN KEY(project_id,import_id) REFERENCES project_import_history(project_id,id) ON DELETE CASCADE,FOREIGN KEY(project_id) REFERENCES projects(id) ON DELETE CASCADE);
    CREATE INDEX idx_project_import_rollbacks_latest ON project_import_rollbacks(project_id, applied_revision DESC);`);
  const insert = db.prepare("INSERT INTO project_import_history VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)");
  insert.run("p", "td", "time-doctor", "2026-01-01", "hash", "td.csv", 1, 1, 10, 10, null, null, 1, '{ "exact": 1 }', '{"parity":"verified"}');
  insert.run("p", "payment", "payment-csv", "2026-01-02", null, "payment.csv", null, null, null, null, 20, 20, 2, null, null);
  db.prepare("INSERT INTO project_import_rollbacks VALUES(?,?,?,?,?,?,?,?)").run("p", "td", 1, 1, '{ "manifest": "bytes must survive" }\n', "checksum-exact", 38, "2026-01-01");
  db.prepare("INSERT INTO project_import_rollbacks VALUES(?,?,?,?,?,?,?,?)").run("p", "payment", 2, 1, '{"payment":20}', "payment-checksum", 14, "2026-01-02");
  return db;
};
const snapshot = db => ({ history: db.prepare("SELECT * FROM project_import_history ORDER BY id").all(), rollback: db.prepare("SELECT * FROM project_import_rollbacks ORDER BY import_id").all() });
const migrate = db => db.transaction(() => applyTimeTrackerHistoryMigration(db)).immediate();

describe("Time Tracker history migration preserves dependent rollback records", () => {
  it("preserves every history/rollback byte, index, FK and metric constraint", () => {
    const db = legacy();
    try {
      const before = snapshot(db);
      migrate(db);
      assert.deepEqual(snapshot(db), before);
      assert.deepEqual(db.pragma("foreign_key_check"), []);
      const fks = db.pragma("foreign_key_list(project_import_rollbacks)");
      assert.equal(fks.filter(fk => fk.table === "project_import_history").length, 2);
      assert.equal(db.prepare("SELECT count(*) AS n FROM sqlite_schema WHERE type='index' AND name IN ('idx_project_import_history_latest','uq_project_import_history_applied_revision','idx_project_import_history_server_order','idx_project_import_rollbacks_latest')").get().n, 4);
      assert.match(db.prepare("SELECT sql FROM sqlite_schema WHERE name='uq_project_import_history_applied_revision'").get().sql, /WHERE applied_revision IS NOT NULL/);
      assert.doesNotThrow(() => db.prepare("INSERT INTO project_import_history VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)").run("p", "tt", "time-tracker", "2026-01-03", "h", "api", -1, -1, -10, -10, null, null, 3, "[]", "{}"));
      assert.throws(() => db.prepare("UPDATE project_import_history SET preview_paid_amount=1 WHERE id='tt'").run());
      db.prepare("DELETE FROM project_import_history WHERE id='td'").run();
      assert.equal(db.prepare("SELECT count(*) AS n FROM project_import_rollbacks WHERE import_id='td'").get().n, 0);
      assert.equal(db.prepare("SELECT count(*) AS n FROM project_import_rollbacks WHERE import_id='payment'").get().n, 1);
    } finally { db.close(); }
  });

  it("fails closed before unknown dependencies, triggers or indexes are destroyed", () => {
    for (const sql of ["CREATE TABLE foreign_child(id,project_id,import_id,FOREIGN KEY(project_id,import_id) REFERENCES project_import_history(project_id,id))", "CREATE INDEX unknown_history_index ON project_import_history(source_hash)", "CREATE TRIGGER unknown_history_trigger AFTER INSERT ON project_import_history BEGIN SELECT 1; END"]) {
      const db = legacy();
      try { db.exec(sql); const before = snapshot(db); assert.throws(() => migrate(db)); assert.deepEqual(snapshot(db), before); assert.equal(db.prepare("SELECT count(*) AS n FROM sqlite_schema WHERE name LIKE '_tt_%_new'").get().n, 0); } finally { db.close(); }
    }
  });

  it("rolls the whole rebuild back on an injected failure after dropping the old child", () => {
    const db = legacy();
    try {
      const before = snapshot(db);
      const exec = db.exec.bind(db);
      const proxy = new Proxy(db, { get(target, key) {
        if (key === "exec") return sql => {
          if (sql.startsWith("DROP TABLE project_import_rollbacks")) { exec("DROP TABLE project_import_rollbacks"); throw new Error("injected failure"); }
          return exec(sql);
        };
        const value = target[key];
        return typeof value === "function" ? value.bind(target) : value;
      } });
      assert.throws(() => db.transaction(() => applyTimeTrackerHistoryMigration(proxy)).immediate());
      assert.deepEqual(snapshot(db), before);
      assert.deepEqual(db.pragma("foreign_key_check"), []);
    } finally { db.close(); }
  });

  it("inspects foreign_key_check and refuses orphaned legacy data", () => {
    const db = legacy();
    try {
      db.pragma("foreign_keys=OFF");
      db.prepare("UPDATE project_import_rollbacks SET import_id='missing' WHERE import_id='td'").run();
      db.pragma("foreign_keys=ON");
      const before = snapshot(db);
      assert.throws(() => migrate(db));
      assert.deepEqual(snapshot(db), before);
    } finally { db.close(); }
  });
});
