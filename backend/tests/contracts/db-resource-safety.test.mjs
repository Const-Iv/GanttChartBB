import { after, before, describe, it } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

const dbPath = path.resolve(process.cwd(), "tmp", `qa-db-resource-safety-${Date.now()}.sqlite`);
fs.mkdirSync(path.dirname(dbPath), { recursive: true });
process.env.DB_PATH = dbPath;

const {
  applyProjectChanges,
  getProjectStateMetadata,
  getResourceSafetyPreflight,
  initDb,
  loadProjectState,
  saveProjectState,
} = await import("../../src/db.js").then((module) => module.default ?? module);

const projectId = "qa-resource-safety";
const baseState = {
  projectName: "Resource safety",
  projectStartDate: "2026-08-01T00:00:00.000Z",
  tasksData: [{
    id: "task-1",
    name: "Task",
    startDate: "2026-08-01T00:00:00.000Z",
    duration: 1,
    dependencies: [],
    status: "done",
    groupId: "group-1",
    parentId: null,
    isParent: false,
    isMilestone: false,
    isCollapsed: false,
    level: 0,
    order: 0,
    taskTypeId: null,
    assignedResources: ["igor-en"],
    progress: 100,
  }],
  groups: [{ id: "group-1", name: "Group", color: "#111111", isCollapsed: false, order: 0 }],
  roles: [], taskTypes: [], workNorms: [], epicTemplates: [],
  resources: [
    { id: "igor-en", firstName: "Igor", lastName: "Gudzovkiy", roleId: null, color: "#000000", maxUnits: 40, hourlyRate: 10, isActive: true },
    { id: "igor-ru", firstName: "Гудзовский", lastName: "Игорь", aliases: [], roleId: null, color: "#000000", maxUnits: 40, hourlyRate: 10, isActive: true },
    { id: "empty", firstName: "Andrey", lastName: "Salkov", roleId: null, color: "#000000", maxUnits: 40, hourlyRate: 0, isActive: true },
  ],
  resourceRates: [
    { id: "rate-en", resourceId: "igor-en", effectiveDate: "2026-01-01", hourlyRate: 10 },
    { id: "rate-empty", resourceId: "empty", effectiveDate: "2026-01-01", hourlyRate: 0 },
  ],
  resourceLoads: [{ id: "load-empty", resourceId: "empty", effectiveDate: "2026-01-01", maxUnits: 40 }],
  resourcePayments: [{ id: "payment-ru", resourceId: "igor-ru", date: "2026-08-01", amount: 58 }],
  importHistory: [], serviceExpenses: [],
  assignments: [{
    taskId: "task-1",
    resourceId: "igor-en",
    units: 100,
    actualHours: 5.5,
    actualDaily: { "2026-08-03": 5.5 },
    actualProvenance: { "2026-08-03": [{ sourceRowId: "row-1" }] },
  }],
  resourceCalendars: [
    { resourceId: "igor-en", workingDays: [1, 2, 3, 4, 5], workingHoursPerDay: 8, exceptions: [] },
    { resourceId: "igor-ru", workingDays: [1, 2, 3, 4, 5], workingHoursPerDay: 8, exceptions: [] },
    { resourceId: "empty", workingDays: [1, 2, 3, 4, 5], workingHoursPerDay: 8, exceptions: [] },
  ],
  reportingPeriods: [], weeklyProfile: null, weeklyReportHistory: [], weeklyReportLineConfig: [],
};

const applyOperation = (changeId, resourceOperation) => {
  const metadata = getProjectStateMetadata(projectId);
  return applyProjectChanges({
    write: {
      changeId,
      baseProjectRevision: metadata.projectRevision,
      baseViewRevision: metadata.viewRevision,
    },
    project: { name: baseState.projectName, startDate: baseState.projectStartDate },
    changes: {},
    resourceOperation,
  }, projectId);
};

before(() => {
  initDb();
  saveProjectState(baseState, projectId);
});

after(() => {
  fs.rmSync(dbPath, { force: true });
});

describe("guarded DB resource operations", () => {
  it("удаляет только пустую карточку после повторного server preflight", () => {
    const preflight = getResourceSafetyPreflight(projectId, "empty");
    assert.equal(preflight.canApply, true);
    assert.deepEqual(preflight.cleanup, { rateCount: 1, loadCount: 1, calendarCount: 1 });

    const acknowledgment = applyOperation("delete-empty", { type: "delete", resourceId: "empty" });
    assert.equal(acknowledgment.applied, true);
    const state = loadProjectState(projectId);
    assert.equal(state.resources.some((resource) => resource.id === "empty"), false);
    assert.equal(state.resourceRates.some((entry) => entry.resourceId === "empty"), false);
    assert.equal(state.resourceLoads.some((entry) => entry.resourceId === "empty"), false);
    assert.equal(state.resourceCalendars.some((entry) => entry.resourceId === "empty"), false);
  });

  it("не удаляет связанную карточку и транзакционно объединяет её в основную", () => {
    const deletePreflight = getResourceSafetyPreflight(projectId, "igor-en");
    assert.equal(deletePreflight.canApply, false);
    assert.throws(
      () => applyOperation("delete-linked", { type: "delete", resourceId: "igor-en" }),
      (error) => error.code === "RESOURCE_DELETE_BLOCKED"
    );

    const mergePreflight = getResourceSafetyPreflight(projectId, "igor-en", "igor-ru");
    assert.equal(mergePreflight.canApply, true);
    const acknowledgment = applyOperation("merge-igor", {
      type: "merge",
      sourceResourceId: "igor-en",
      targetResourceId: "igor-ru",
    });
    assert.equal(acknowledgment.applied, true);

    const state = loadProjectState(projectId);
    assert.equal(state.resources.some((resource) => resource.id === "igor-en"), false);
    const target = state.resources.find((resource) => resource.id === "igor-ru");
    assert.deepEqual(target.aliases, ["Igor Gudzovkiy"]);
    assert.equal(state.assignments[0].resourceId, "igor-ru");
    assert.deepEqual(state.assignments[0].actualProvenance, {
      "2026-08-03": [{ sourceRowId: "row-1" }],
    });
    assert.deepEqual(state.tasksData[0].assignedResources, ["igor-ru"]);
    assert.equal(state.resourcePayments[0].resourceId, "igor-ru");
  });
});
