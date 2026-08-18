import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { buildResourceOperationPlan } = require("../../src/resourceSafety");

const createState = () => ({
  resources: [
    { id: "igor-en", firstName: "Igor", lastName: "Gudzovkiy", isActive: true },
    { id: "igor-ru", firstName: "Гудзовский", lastName: "Игорь", aliases: [], isActive: true },
    { id: "empty", firstName: "Andrey", lastName: "Salkov", isActive: true },
  ],
  tasksData: [{ id: "task-1", name: "Task", status: "done", isParent: false, assignedResources: ["igor-en"] }],
  assignments: [{
    taskId: "task-1",
    resourceId: "igor-en",
    units: 100,
    actualHours: 5.5,
    actualDaily: { "2026-08-03": 5.5 },
    actualProvenance: { "2026-08-03": [{ sourceRowId: "row-1" }] },
  }],
  resourcePayments: [{ id: "payment-1", resourceId: "igor-ru", amount: 58, date: "2026-08-01" }],
  resourceRates: [
    { id: "rate-en", resourceId: "igor-en", effectiveDate: "2026-01-01", hourlyRate: 10 },
    { id: "rate-empty", resourceId: "empty", effectiveDate: "2026-01-01", hourlyRate: 0 },
  ],
  resourceLoads: [{ id: "load-empty", resourceId: "empty", effectiveDate: "2026-01-01", maxUnits: 40 }],
  resourceCalendars: [
    { resourceId: "igor-en", workingDays: [1, 2, 3, 4, 5], workingHoursPerDay: 8, exceptions: [] },
    { resourceId: "igor-ru", workingDays: [1, 2, 3, 4, 5], workingHoursPerDay: 8, exceptions: [] },
    { resourceId: "empty", workingDays: [1, 2, 3, 4, 5], workingHoursPerDay: 8, exceptions: [] },
  ],
});

describe("resource safety planner", () => {
  it("разрешает delete только после нулевых бизнес-связей и перечисляет техническую очистку", () => {
    const plan = buildResourceOperationPlan(createState(), { type: "delete", resourceId: "empty" });

    assert.equal(plan.canApply, true);
    assert.deepEqual(plan.usage, {
      assignedTaskCount: 0,
      assignedTaskNames: [],
      completedTaskCount: 0,
      actualHours: 0,
      paymentCount: 0,
      paymentTotal: 0,
      administrativeNormCount: 0,
      administrativeFactCount: 0,
      administrativeActualHours: 0,
    });
    assert.deepEqual(plan.cleanup, { rateCount: 1, loadCount: 1, calendarCount: 1 });
    assert.deepEqual(plan.changes.resources.delete, ["empty"]);
  });

  it("блокирует hard delete сотрудника с задачей и фактом", () => {
    const plan = buildResourceOperationPlan(createState(), { type: "delete", resourceId: "igor-en" });

    assert.equal(plan.canApply, false);
    assert.equal(plan.code, "RESOURCE_DELETE_BLOCKED");
    assert.equal(plan.usage.assignedTaskCount, 1);
    assert.equal(plan.usage.actualHours, 5.5);
  });

  it("не теряет агрегированный факт при пустом actualDaily", () => {
    const state = createState();
    state.assignments.push({
      taskId: "orphan-actual",
      resourceId: "empty",
      units: 100,
      actualHours: 2.5,
      actualDaily: {},
    });

    const plan = buildResourceOperationPlan(state, { type: "delete", resourceId: "empty" });

    assert.equal(plan.canApply, false);
    assert.equal(plan.usage.assignedTaskCount, 1);
    assert.deepEqual(plan.usage.assignedTaskNames, ["orphan-actual"]);
    assert.equal(plan.usage.actualHours, 2.5);
  });

  it("блокирует delete при ссылке только из parent-задачи", () => {
    const state = createState();
    state.tasksData.push({
      id: "parent-task",
      name: "Parent task",
      status: "in-progress",
      isParent: true,
      assignedResources: ["empty"],
    });

    const plan = buildResourceOperationPlan(state, { type: "delete", resourceId: "empty" });

    assert.equal(plan.canApply, false);
    assert.equal(plan.usage.assignedTaskCount, 1);
    assert.deepEqual(plan.usage.assignedTaskNames, ["Parent task"]);
  });

  it("блокирует delete при orphan-assignment даже без факта", () => {
    const state = createState();
    state.assignments.push({ taskId: "orphan-task", resourceId: "empty", units: 100, actualHours: 0 });

    const plan = buildResourceOperationPlan(state, { type: "delete", resourceId: "empty" });

    assert.equal(plan.canApply, false);
    assert.equal(plan.usage.assignedTaskCount, 1);
    assert.deepEqual(plan.usage.assignedTaskNames, ["orphan-task"]);
  });

  it("строит merge в русскую карточку с переносом связей и alias", () => {
    const plan = buildResourceOperationPlan(createState(), {
      type: "merge",
      sourceResourceId: "igor-en",
      targetResourceId: "igor-ru",
    });

    assert.equal(plan.canApply, true);
    assert.deepEqual(plan.conflicts, []);
    assert.deepEqual(plan.changes.resources.delete, ["igor-en"]);
    assert.deepEqual(plan.changes.resources.upsert[0].aliases, ["Igor Gudzovkiy"]);
    assert.equal(plan.changes.assignments.upsert[0].resourceId, "igor-ru");
    assert.deepEqual(plan.changes.assignments.upsert[0].actualProvenance, {
      "2026-08-03": [{ sourceRowId: "row-1" }],
    });
    assert.deepEqual(plan.changes.tasks.upsert[0].assignedResources, ["igor-ru"]);
  });

  it("останавливает merge при конфликте одной задачи", () => {
    const state = createState();
    state.assignments.push({ taskId: "task-1", resourceId: "igor-ru", units: 100, actualHours: 1 });
    const plan = buildResourceOperationPlan(state, {
      type: "merge",
      sourceResourceId: "igor-en",
      targetResourceId: "igor-ru",
    });

    assert.equal(plan.canApply, false);
    assert.equal(plan.code, "RESOURCE_MERGE_BLOCKED");
    assert.equal(plan.conflicts[0].kind, "assignment");
  });

  it("блокирует delete и merge, пока к сотруднику привязана админка", () => {
    const state = createState();
    state.administrativeWorkloadNorms = [{
      id: "admin-norm-empty",
      resourceId: "empty",
      effectiveDate: "2026-08-01",
      mode: "hours",
      fixedWeeklyHours: 5,
    }];
    state.administrativeWorkloadFacts = [{
      id: "admin-fact-empty",
      resourceId: "empty",
      date: "2026-08-04",
      category: "daily",
      hours: 0.5,
    }];

    const deletePlan = buildResourceOperationPlan(state, { type: "delete", resourceId: "empty" });
    assert.equal(deletePlan.canApply, false);
    assert.equal(deletePlan.usage.administrativeNormCount, 1);
    assert.equal(deletePlan.usage.administrativeFactCount, 1);
    assert.equal(deletePlan.usage.administrativeActualHours, 0.5);

    const mergePlan = buildResourceOperationPlan(state, {
      type: "merge",
      sourceResourceId: "empty",
      targetResourceId: "igor-ru",
    });
    assert.equal(mergePlan.canApply, false);
    assert.ok(mergePlan.conflicts.some((conflict) => conflict.kind === "administrative-workload"));
  });
});
