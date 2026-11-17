import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { buildPeriodWorkLedger, reconcilePeriodWork } = require('../../src/lib/periodWorkLedger');
const { getTaskWorkingDateKeys, getTaskSegmentWorkingDateKeys } = require('../../src/periodPlans');
const calendar = { getWorkingDateKeys: getTaskWorkingDateKeys, getSegmentWorkingDateKeys: getTaskSegmentWorkingDateKeys };
const { captureTaskPlanningHistory } = require("../../src/lib/taskPlanningHistory");
const request = { freezeMode: 'status', freezeBoundary: '2026-09-02' };
const source = () => ({
  tasksData: [{ id: 'task', name: 'Work', work: 33.7, status: 'todo', duration: 1,
    startDate: '2026-09-02T00:00:00.000Z', dependencies: [],
    plannedDailyHours: { '2026-06-01': 1.7, '2026-06-02': 32 } }],
  resources: [{ id: 'resource' }],
  assignments: [{ taskId: 'task', resourceId: 'resource', units: 40, actualHours: 0 }],
});

test('server reconstructs the ledger from serialized source and preserves overflow evidence', () => {
  const snapshot = source();
  const before = JSON.stringify(snapshot);
  const ledger = buildPeriodWorkLedger({ snapshot, request, ...calendar });
  assert.equal(ledger.consistent, true);
  assert.equal(ledger.entries[0].remainingHours, 33.7);
  assert.equal(ledger.entries[0].overflowHours, 0);
  assert.equal(ledger.entries[0].accountedHours, 33.7);
  assert.deepEqual(ledger.entries[0].derivedDailyHours, { '2026-09-02': 33.7 });
  assert.equal(JSON.stringify(snapshot), before);
});

test('server rejects a changed volume or assignment independently of client evidence', () => {
  const original = source();
  const candidate = structuredClone(original);
  candidate.tasksData[0].plannedDailyHours = { '2026-09-02': 33.7 };
  assert.equal(reconcilePeriodWork({ source: original, candidate, request, ...calendar }).consistent, true);
  candidate.assignments[0].units = 100;
  candidate.tasksData[0].plannedDailyHours['2026-09-02'] = 1.7;
  const result = reconcilePeriodWork({ source: original, candidate, request, ...calendar });
  assert.equal(result.consistent, false);
  assert.deepEqual(result.violations.map((item) => item.code).sort(), ['assignment_changed', 'remaining_hours_changed']);
});

test('status mode moves the physical remainder while keeping the serialized historical source', () => {
  const original = source();
  original.tasksData[0] = { id: 'task', name: 'Work', work: 24, remainingHours: 8, status: 'in-progress', duration: 3,
    startDate: '2026-09-04T00:00:00.000Z',
    plannedDailyHours: { '2026-09-04': 4, '2026-09-05': 4, '2026-09-07': 8, '2026-09-08': 8 } };
  const candidate = structuredClone(original);
  candidate.tasksData[0] = { ...candidate.tasksData[0], startDate: '2026-09-09T00:00:00.000Z', duration: 1,
    planningHistory: captureTaskPlanningHistory(original.tasksData[0], '2026-09-08'),
    plannedDailyHours: { '2026-09-09': 8 } };
  const result = reconcilePeriodWork({ source: original, candidate,
    request: { freezeMode: 'status', freezeBoundary: '2026-09-08' }, ...calendar });
  assert.deepEqual(result.violations, []);
});

test('boundary mode retains sparse protected hours and a historical manual weekend', () => {
  const original = source();
  original.tasksData[0] = { id: 'task', name: 'Work', work: 24, remainingHours: 8, status: 'in-progress', duration: 4,
    startDate: '2026-09-04T00:00:00.000Z', manualWorkingDates: ['2026-09-05'],
    plannedDailyHours: { '2026-09-04': 4, '2026-09-05': 4, '2026-09-07': 8, '2026-09-08': 8 } };
  const candidate = structuredClone(original);
  candidate.tasksData[0] = { ...candidate.tasksData[0], breakDates: ['2026-09-08'],
    planningHistory: captureTaskPlanningHistory(original.tasksData[0], '2026-09-08'),
    plannedDailyHours: { '2026-09-04': 4, '2026-09-05': 4, '2026-09-07': 8, '2026-09-09': 8 } };
  const options = { source: original, candidate,
    request: { freezeMode: 'boundary', freezeBoundary: '2026-09-08' }, ...calendar };
  assert.deepEqual(reconcilePeriodWork(options).violations, []);
  delete candidate.tasksData[0].plannedDailyHours['2026-09-05'];
  assert.ok(reconcilePeriodWork(options).violations.some(item => item.code === 'frozen_profile_changed' && item.date === '2026-09-05'));
});

test('server rejects loss of confirmed protected segment remainder', () => {
  const original = source();
  original.tasksData[0] = { id: 'task', name: 'Work', work: 16, status: 'in-progress', duration: 4,
    startDate: '2026-09-03T12:00:00.000Z', dependencies: [],
    plannedDailyHours: { '2026-09-03': 8, '2026-09-08': 8 }, segments: [
      { id: 'protected', status: 'in-progress', startDate: '2026-09-03T12:00:00.000Z', duration: 1, loadHours: 8, remainingHours: 4 },
      { id: 'future', status: 'todo', startDate: '2026-09-08T12:00:00.000Z', duration: 1, loadHours: 8, remainingHours: 8 },
    ] };
  original.assignments[0].actualHours = 4;
  const candidate = structuredClone(original);
  const options = { source: original, candidate,
    request: { freezeMode: 'boundary', freezeBoundary: '2026-09-07' }, ...calendar };
  assert.equal(reconcilePeriodWork(options).consistent, true);
  delete candidate.tasksData[0].segments[0].remainingHours;
  assert.ok(reconcilePeriodWork(options).violations.some(row => row.code === 'remaining_estimate_changed'));
  candidate.tasksData[0].segments[0].remainingHours = 3;
  assert.ok(reconcilePeriodWork(options).violations.some(row => row.code === 'remaining_estimate_changed'));
});
