import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdtemp, rm, readFile, readdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const { identify, routes, actions, background } = require("../../src/diagnostics/actions");
const { createReport } = require("../../src/diagnostics/report");
const { createDiagnosticStore, queryDiagnostics, hashId } = require("../../src/diagnostics/store");
const { sanitizeEvent } = require("../../src/diagnostics/schema");

test("all production methods have an explicit classification on both mounts", async () => {
  const base = new URL("../../src/", import.meta.url);
  const files = ["index.js", ...(await readdir(new URL("routes/", base))).map(file => "routes/" + file)];
  const found = new Set();
  for (const file of files) {
    const name = path.basename(file, ".js");
    const prefix = name === "index" ? "" : name === "snapshots" ? "/saves" : "/" + name.replace(/[A-Z]/g, c => "-" + c.toLowerCase());
    const source = await readFile(new URL(file, base), "utf8");
    const pattern = /(?:app|router)\.(get|head|put|post|delete|patch)\(["\x60](?:\$\{prefix\})?([^"\x60]+)/g;
    for (const [, method, route] of source.matchAll(pattern)) {
      const template = prefix + route.replace(/:\w+/g, ":id").replace(/\/$/, "");
      const key = method.toUpperCase() + " " + template;
      found.add(key);
      for (const mount of ["/api", "/gant/api"]) {
        const command = identify(method.toUpperCase(), mount + template.replace(":id", "PRIVATE")).action;
        assert.ok(actions.has(command), key);
        assert.equal(command, routes[key]);
        assert.ok(!command.includes("PRIVATE"));
      }
    }
  }
  assert.equal(found.size, 84);
  assert.deepEqual(found, new Set(Object.keys(routes)));
  assert.ok(background.has("ingest"));
  assert.equal(identify("GET", "/api/state/PRIVATE").action, undefined);
});

test("explicit application refusal codes stay recognizable without opening the free-text allowlist", async () => {
  const files = ["db.js", ...(await readdir(new URL("../../src/routes/", import.meta.url))).map(name => "routes/" + name)];
  const codes = new Set();
  for (const file of files) {
    const content = await readFile(new URL("../../src/" + file, import.meta.url), "utf8");
    for (const [, code] of content.matchAll(/["']((?:PERIOD_REPLAN|IMPORT|MANUAL_PM_PLAN|SCENARIO|OPTIMIZATION|SAVED_STATE|RESOURCE|MANUAL_MOVE)_[A-Z][A-Z_]*[A-Z])["']/g)) codes.add(code);
  }
  assert.ok(codes.has("PERIOD_REPLAN_ROLLBACK_STALE"));
  for (const code of codes) assert.equal(sanitizeEvent({ event: "request.error", code }).code, code);
  assert.equal(sanitizeEvent({ event: "request.error", code: "IMPORT_PRIVATE_VALUE" }).code, "UNKNOWN_ERROR");
});

const now = Date.now();
const at = seconds => new Date(now + seconds * 1000).toISOString();
const sink = { state: "ready", observedAt: at(0), stale: false };
const failure = (seconds, operationId = randomUUID()) => ({ receivedAt: at(seconds), operationId, source: "server",
  action: "importApply", phase: "transaction", event: "request.error", status: 500, code: "SQLITE_BUSY",
  outcome: "error", projectKey: "project", serverRelease: "first" });

test("one operation has one cause, a rolling inclusive threshold, and a per-release denominator", () => {
  const report = createReport();
  const one = failure(0);
  report.observe(one);
  report.observe({ ...one, event: "request.finished" });
  report.observe({ ...one, source: "client", event: "autosave.error", code: "UNKNOWN_ERROR" });
  report.observe({ ...failure(0), status: 403, code: "ACCESS_DENIED" });
  report.observe({ ...failure(0), status: 400, code: "INVALID_INPUT" });
  assert.equal(report.finish(sink, 0).signals.length, 0);
  report.observe(failure(600));
  report.observe(failure(90));
  report.observe({ ...failure(601), projectKey: "other" });
  report.observe({ ...failure(601), status: 200, event: "request.finished", code: undefined, outcome: "success", serverRelease: "second" });
  const result = report.finish(sink, 0);
  assert.equal(result.signals.length, 1);
  assert.equal(result.signals[0].triggered, at(600));
  assert.equal(result.signals[0].count, 4);
  assert.equal(result.signals[0].projects, 2);
  assert.equal(result.byVersion.find(row => row.release === "second").errorShare, 0);
  assert.equal(result.byVersion.find(row => row.release === "first").failed, 4);
  const spaced = createReport();
  for (const t of [0, 300, 601]) spaced.observe(failure(t));
  assert.equal(spaced.finish(sink, 0).signals.length, 0);
});

test("critical signals, lost acknowledgement, recovery, freshness and gaps are independent", () => {
  const report = createReport();
  const event = failure(-5);
  report.observe({ ...event, code: "PERIOD_REPLAN_READBACK_MISMATCH", status: 409 });
  report.observe({ ...failure(-4), event: "diagnostics.status", code: "LOW_DISK", action: undefined });
  report.observe({ event: "diagnostics.status", receivedAt: at(-3), source: "server", code: "SINK_RECOVERED" });
  const saved = { ...failure(-3), status: 200, code: undefined, outcome: "success", confirmation: "transaction" };
  report.observe({ ...saved, event: "request.finished" });
  report.observe({ ...saved, event: "client.request", source: "client", outcome: "unknown", code: "NETWORK_ERROR", level: "error" });
  report.observe({ event: "client.gap", code: "DELIVERY_UNKNOWN" });
  const result = report.finish(sink, 0, now);
  assert.ok(result.signals.some(item => item.state === "recovered"));
  assert.ok(result.signals.some(item => item.priority === "critical" && item.state === "open"));
  assert.ok(result.evidence.some(item => item.client && item.result.includes("подтвердил")));
  assert.equal(result.gaps, 1);
  assert.equal(result.incomplete, true);
  assert.ok(report.finish({ ...sink, observedAt: at(-121) }, 0, now).signals.some(s => s.state === "unknown"));
});

test("bounded fields never preserve raw object identifiers, payloads or unapproved command names", () => {
  const event = sanitizeEvent({ event: "workspace.edit", action: "SECRET", objects: ["SECRET", "f".repeat(32)],
    beforeStatus: "SECRET", afterStatus: "done", fields: ["name", "SECRET"], payload: "SECRET", shiftDays: 4 });
  assert.doesNotMatch(JSON.stringify(event), /SECRET/);
  assert.deepEqual(event.fields, ["name"]);
  assert.equal(event.shiftDays, 4);
  assert.equal(event.afterStatus, "done");
});

test("30-day history, independent windows, all-match report beyond page and private search filters", async () => {
  const directory = await mkdtemp(path.join(tmpdir(), "diagnostics-window-"));
  let clock = now;
  const day = 86400000;
  const release = "c".repeat(40);
  const store = createDiagnosticStore({ directory, minFreeBytes: 0, now: () => clock, release });
  try {
    const sessionId = randomUUID();
    const actorKey = store.actorKey("private");
    for (let i = 0; i < 3; i++) store.write({ ...failure(i), level: "error", actorKey, sessionId,
      objects: [hashId("object", "PRIVATE").slice(0, 32)], projectKey: hashId("project", "proj") });
    store.count("health", false);
    await store.flush();
    clock += 29 * day;
    await store.flush();
    const result = await queryDiagnostics({ directory, session: sessionId, actor: actorKey, project: "proj",
      release, action: "importApply", object: "PRIVATE", limit: 1, summary: true });
    assert.equal(result.events.length, 1);
    assert.equal(result.matched, 3);
    assert.equal(result.summary.signals[0].count, 3);
    assert.ok(result.windows.events.earliest && result.windows.errors.latest);
    assert.doesNotMatch(JSON.stringify(result), /PRIVATE/);
    assert.equal((await queryDiagnostics({ directory, object: "other" })).matched, 0);
    assert.equal((await queryDiagnostics({ directory, action: "health" })).events[0].readCount, 1);
    clock += 2 * day;
    await store.flush();
    assert.equal((await queryDiagnostics({ directory, object: "PRIVATE" })).matched, 0);
  } finally { await store.close(); await rm(directory, { recursive: true, force: true }); }
});

test("a linked query reaches the server even when browser events arrive later and in a separate file", async () => {
  const directory = await mkdtemp(path.join(tmpdir(), "diagnostics-links-"));
  const store = createDiagnosticStore({ directory, minFreeBytes: 0 });
  try {
    const action = randomUUID();
    const write = randomUUID();
    store.write({ event: "request.finished", outcome: "success", operationId: write, confirmation: "write_ack", projectRevision: 7 });
    store.write({ event: "workspace.edit", source: "client", operationId: action, action: "rename" });
    store.write({ event: "autosave.error", source: "client", operationId: write, actionIds: [action], code: "NETWORK_ERROR", level: "error" });
    store.write({ event: "workspace.edit", source: "client", operationId: randomUUID(), action: "remove" });
    await store.flush();
    for (const operation of [action, write]) {
      const result = await queryDiagnostics({ directory, operation, summary: true });
      assert.equal(result.matched, 3);
      assert.ok(result.summary.evidence.some(item => item.client && item.result.includes("подтвердил")));
    }
  } finally { await store.close(); await rm(directory, { recursive: true, force: true }); }
});

test("no changes and replayed no-ops are not commits, and the latest failure remains visible after 50 saves", () => {
  const report = createReport();
  const ack = { event: "request.finished", source: "server", action: "projectSave", confirmation: "write_ack", outcome: "success" };
  for (let i = 0; i < 60; i++) report.observe({ ...ack, operationId: randomUUID(), receivedAt: at(i) });
  const noop = randomUUID();
  report.observe({ ...ack, operationId: noop, outcome: "noop", receivedAt: at(61) });
  report.observe(sanitizeEvent({ ...ack, operationId: noop, applied: false, outcome: "replayed", receivedAt: at(62) }));
  report.observe(failure(63));
  report.observe({ event: "planning.finished", source: "client", action: "background", repeatCount: 12, outcome: "success" });
  const summary = report.finish(sink, 0, now);
  assert.equal(summary.evidence.find(item => item.operation === noop).result, "Сервер не изменил проект");
  assert.ok(summary.evidence.some(item => item.reason === "База занята"));
  assert.equal(summary.byVersion.find(item => item.action === "background").operations, 12);
});

test("all 40 product groups have routed, local, or lifecycle observations that survive ingestion", async () => {
  // Group order follows the approved action inventory. This checks the wiring, not UI execution.
  const groups = [
    "login logout sessionReady accountChanged readOnly", "projectList projectFilter projectSelect projectRefresh",
    "projectCreate archiveRequest unarchiveRequest deleteRequest projectCancel projectDelete", "projectOpen partialLoad reload",
    "projectChangeStart schedulePolicy interval", "groupDelete groupMove groupUngroup",
    "epicCreate epicPromote epicDuplicate epicMove", "taskInsert taskDuplicate taskDelete rename",
    "status", "moveDirect moveChain moveDetach moveNearest movePrepare moveRelease moveOverload autoShift taskPin", "segment taskSplit",
    "depend", "assign epicAssign epicUndo", "resourceCheck resourceMerge resourceDelete resourceTarget resourceBlocked resourceCancel", "rateSave loadSave crewConfirm crewCancel adminSave",
    "calendarException", "create edit remove", "budgetReserve paymentReview", "undo redo", "projectSave conflict retry pageExit",
    "snapshotList snapshotCreate snapshotOpen snapshotPin snapshotUnpin snapshotDelete restoreCancel restoreConfirm",
    "fileSelected fileCheck fileApply fileDownload", "doctorCheck doctorReport trackerCheck trackerReport",
    "hoursFile paymentFile importMap importResolve importCandidates", "draftList draftSave draftClear importBack importSelect",
    "importApply importRollback importConfirm importCancel", "scenarioCreate scenarioEdit scenarioCancel scenarioDelete scenarioClone",
    "calculateScenario scenarioCompare scenarioRecommend scenarioTransfer", "recalculate background",
    "optimizerStart optimizerStop optimizerContinue optimizerSave optimizerSelect optimizerApply",
    "baselineList baselineCreate baselineOpen baselineDelete planSelect", "periodGenerate periodSnapshot periodCopy periodPublish",
    "replanCompare replanApply replanResult replanRollback rollbackCheck", "pmDraft pmPreview pmManualApprove pmCorrect pmCost pmDelete",
    "analytics crossLoad metric issueOpen issueCheck issueReturn", "reportImport reportBuild reportSave reportDownload reportOpen reportArchive",
    "navigate filter sort view", "crash rejection resourceError offline online", "storageClaim storageRelease health", "ingest",
  ];
  const sources = ["src/app/page.tsx", "src/lib/api.ts", "src/lib/diagnostics.ts", "src/lib/diagnosticChanges.ts",
    "src/lib/gantt/useManualMove.ts", "backend/src/diagnostics/http.js", ...["BudgetReserve", "ManualMoveDialog", "MetricHelpTooltip",
      "PeriodPlanningPanel", "PlanningDataIssues", "ProjectAccess", "ProjectsList", "SavedStatesDialogController",
      "TeamPlansPanel", "WeeklyReportPanel"].map(name => "src/app/_components/" + name + ".tsx")];
  const source = (await Promise.all(sources.map(file => readFile(new URL("../../../" + file, import.meta.url), "utf8")))).join("\n");
  assert.equal(groups.length, 40);
  for (const [index, group] of groups.entries()) for (const action of group.split(" ")) {
    assert.equal(sanitizeEvent({ event: "client.action", action }).action, action);
    assert.ok(Object.values(routes).includes(action) || source.includes('"' + action + '"'), "group " + (index + 1) + ": " + action);
  }
});

test("a real sink recovery follows its failure even if each time read advances the clock", async () => {
  const directory = await mkdtemp(path.join(tmpdir(), "diagnostics-recovery-"));
  let clock = Date.now();
  let lowDisk = false;
  const store = createDiagnosticStore({ directory, now: () => clock++,
    statfs: async () => ({ bavail: lowDisk ? 0 : 20_000_000_000, bsize: 1 }) });
  try {
    await store.flush();
    lowDisk = true;
    store.write({ event: "request.started" });
    await store.flush();
    const before = await queryDiagnostics({ directory, summary: true });
    assert.equal(before.summary.signals.find(item => item.code === "LOW_DISK").state, "open");
    lowDisk = false;
    await store.flush();
    const after = await queryDiagnostics({ directory, summary: true });
    const warnings = after.summary.signals.filter(item => item.code === "LOW_DISK");
    assert.equal(warnings.length, 1);
    assert.equal(warnings[0].state, "recovered");
    assert.ok(warnings[0].recoveredAt > warnings[0].last);
    assert.equal(after.summary.gaps, 1);
  } finally { await store.close(); await rm(directory, { recursive: true, force: true }); }
});
