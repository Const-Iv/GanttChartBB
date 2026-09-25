import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { test } from "node:test";

const require = createRequire(import.meta.url);
const { resolveWorkEstimate, resolveRemainingWork, normativeWorkHours, sumWorkHours, sameHours } = require("../../src/lib/taskWorkEstimate.js");
const norm = { id: "two-minutes", unitCount: 1, minutesPerUnit: 2 };

test("catalog quantity is a creation default; each task unit takes the recorded minutes", () => {
  assert.equal(normativeWorkHours(10, { ...norm, unitCount: 10 }), 1 / 3);
  assert.equal(normativeWorkHours(1, norm), 1 / 30);
  assert.equal(normativeWorkHours(0.25, norm), 1 / 120);
  assert.equal(normativeWorkHours(0, norm), 0);
  assert.equal(normativeWorkHours(undefined, norm), null);
  assert.equal(normativeWorkHours(1e308, { minutesPerUnit: 60 }), 1e308);
  assert.equal(normativeWorkHours(1e308, { minutesPerUnit: 1e308 }), null);
  assert.equal(sameHours(1e-20, 0), false);
});

test("legacy saved estimates preserve their hours without claiming manual authorship", () => {
  const task = { work: 0.7, workUnits: 1 };
  assert.equal(resolveWorkEstimate(task, norm).issue, null);
  assert.equal(resolveWorkEstimate(task, norm).source, "stored");
  assert.equal(resolveWorkEstimate(task, norm).hours, 0.7);
  assert.equal(resolveWorkEstimate(task, { ...norm, minutesPerUnit: 50 }).hours, 0.7);
  const manual = resolveWorkEstimate({ ...task, workPlan: { source: "manual" } }, norm);
  assert.equal(manual.hours, 0.7);
  assert.equal(manual.normativeHours, 1 / 30);
  assert.equal(manual.source, "manual");
  assert.equal(manual.issue, null);
  assert.deepEqual(task, { work: 0.7, workUnits: 1 });
});

test("a plan norm snapshot survives catalog updates; a new plan can use the new norm", () => {
  const task = { workUnits: 1, work: 1 / 30, workPlan: { source: "norm", norm } };
  const changedNorm = { ...norm, minutesPerUnit: 3 };
  assert.equal(resolveWorkEstimate(task, changedNorm).hours, 1 / 30);
  assert.equal(resolveWorkEstimate({ ...task, workPlan: { source: "norm", norm: changedNorm } }, changedNorm).hours, 0.05);
  assert.equal(resolveWorkEstimate({ ...task, workPlan: { source: "norm" } }, changedNorm).issue, "missing_work_norm");
});

test("zero manual plan is distinct from absent and invalid estimates", () => {
  assert.equal(resolveWorkEstimate({ work: 0, workUnits: 1, workPlan: { source: "manual" } }, norm).hours, 0);
  assert.equal(resolveWorkEstimate({ workPlan: { source: "manual" } }, norm).issue, "missing_manual_estimate");
  assert.equal(resolveWorkEstimate({ work: -1 }, norm).issue, "invalid_estimate");
  assert.equal(resolveWorkEstimate({ workUnits: 1 }, null).issue, "missing_work_norm");
  assert.equal(resolveWorkEstimate({ work: 0.7 }, null).source, "stored");
});

test("remaining units and actual time produce independent estimates", () => {
  const task = { status: "in-progress", workUnits: 10, remainingUnits: 6 };
  const estimate = resolveWorkEstimate(task, norm);
  const remaining = resolveRemainingWork(task, estimate, 15 / 60);
  assert.equal(remaining.hours, 12 / 60);
  assert.equal(remaining.forecastHours, 27 / 60);
  assert.equal(resolveRemainingWork(task, estimate, 35 / 60).hours, 12 / 60);
});

test("manual remaining estimate has priority; manual total governs remaining unit cost", () => {
  const task = { status: "in-progress", work: 2, workUnits: 10, remainingUnits: 6, workPlan: { source: "manual" } };
  const estimate = resolveWorkEstimate(task, norm);
  assert.equal(resolveRemainingWork(task, estimate, 3).hours, 1.2);
  assert.equal(resolveRemainingWork({ ...task, remainingHours: 0.25 }, estimate, 3).forecastHours, 3.25);
});

test("completion removes remaining work and spending the estimate does not prove completion", () => {
  const estimate = resolveWorkEstimate({ work: 1 }, null);
  assert.equal(resolveRemainingWork({ status: "done" }, estimate, 2).forecastHours, 2);
  assert.equal(resolveRemainingWork({ status: "in-progress" }, estimate, 2).issue, "missing_remaining_estimate");
  assert.equal(resolveRemainingWork({ status: "in-progress", progress: 25 }, estimate, 2).hours, null);
});

test("calculated remainder uses the saved plan without mutating progress or manual fields", () => {
  const task = { status: "todo", work: 10, progress: 0 };
  const before = structuredClone(task);
  const estimate = resolveWorkEstimate(task, norm);
  const result = resolveRemainingWork(task, estimate, 1);
  assert.equal(result.hours, 9);
  assert.equal(result.source, "plan_minus_actual");
  assert.equal(result.forecastHours, 10);
  assert.equal(resolveRemainingWork(task, estimate, 2).hours, 8);
  assert.equal(resolveRemainingWork({ ...task, remainingHours: 12 }, estimate, 1).hours, 12);
  assert.equal(resolveRemainingWork({ ...task, remainingHours: 0 }, estimate, 12).hours, 0);
  assert.equal(resolveRemainingWork({ ...task, remainingHours: -1 }, estimate, 1).issue, "invalid_remaining_estimate");
  assert.deepEqual(task, before);
});

test("spent plans cannot disappear through a high progress value or missing actual evidence", () => {
  const estimate = resolveWorkEstimate({ work: 10 }, null);
  for (const actual of [10, 12]) for (const progress of [0, 99, 100]) {
    assert.equal(resolveRemainingWork({ status: "in-progress", progress }, estimate, actual).issue, "missing_remaining_estimate");
  }
  assert.equal(resolveRemainingWork({ status: "todo" }, estimate, null).issue, "missing_actual_hours");
  assert.equal(resolveRemainingWork({ status: "todo", work: 0 }, resolveWorkEstimate({ work: 0 }, null), 0).hours, 0);
  assert.equal(resolveRemainingWork({ status: "todo", work: 0 }, resolveWorkEstimate({ work: 0 }, null), 1).hours, null);
});

test("remaining segment plans use completion status, preserve fractions and never add actuals twice", () => {
  const estimate = resolveWorkEstimate({ work: 0.1 }, null);
  const task = { status: "in-progress", segments: [{ status: "done", loadHours: 0.05 },
    { status: "todo", loadHours: 1 / 30, remainingHours: 1 / 30 }, { status: "in-progress", remainingHours: 1 / 60 }] };
  const result = resolveRemainingWork(task, estimate, 0.2);
  assert.equal(result.hours, 0.05);
  assert.equal(result.forecastHours, 0.25);
  delete task.segments[1].remainingHours;
  assert.equal(resolveRemainingWork(task, estimate, 0.2).issue, "missing_remaining_estimate");
  assert.equal(sumWorkHours(Array.from({ length: 3000 }, () => 1 / 30)), 100);
});
