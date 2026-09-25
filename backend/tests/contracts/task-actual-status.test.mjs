import { test } from 'node:test';
import assert from 'node:assert/strict';
import model from '../../src/lib/taskActualStatus.js';

test('only a confirmed completion before the boundary makes an old plan historical', () => {
  const task = { status: 'done', actualFinish: '2026-08-21T12:00:00.000Z' };
  assert.equal(model.isTaskCompletedBefore(task, '2026-09-09'), true);
  assert.equal(model.isTaskCompletedBefore({ ...task, actualFinish: new Date(task.actualFinish) }, '2026-09-09'), true);
  for (const value of [null, '', 'invalid', '2026-09-09T12:00:00.000Z', '2026-09-10T12:00:00.000Z']) {
    assert.equal(model.isTaskCompletedBefore({ ...task, actualFinish: value }, '2026-09-09'), false);
  }
  assert.equal(model.isTaskCompletedBefore({ ...task, status: 'in-progress' }, '2026-09-09'), false);
});

test('written facts start leaf work once, without changing progress, completion or manual remainder', () => {
  const todo = { id: 'todo', status: 'todo', progress: 0, work: 10, remainingHours: 12 };
  const done = { id: 'done', status: 'done', progress: 100 };
  const parent = { id: 'parent', status: 'todo', isParent: true };
  const before = { tasksData: [todo, done, parent], assignments: [] };
  const after = { ...before, assignments: before.tasksData.map(task => ({ taskId: task.id, resourceId: 'r',
    actualHours: 0, actualDaily: { '2026-09-08': 1 } })) };
  const result = model.reconcileWrittenActualStatus(before, after);
  assert.deepEqual(result.tasksData[0], { ...todo, status: 'in-progress' });
  assert.equal(result.tasksData[1], done);
  assert.equal(result.tasksData[2], parent);
  assert.equal(result.assignments, after.assignments);
  assert.equal(model.reconcileWrittenActualStatus(result, result), result);
  assert.equal(model.reconcileWrittenActualStatus(after, { ...after, projectName: 'renamed' }).tasksData[0], todo);
  const recalculated = { ...after, tasksData: after.tasksData.map(task => ({ ...task, float: 1 })) };
  assert.equal(model.reconcileWrittenActualStatus(after, recalculated), recalculated);
  assert.equal(recalculated.tasksData[0].status, 'todo');
  assert.equal(todo.status, 'todo');
});
