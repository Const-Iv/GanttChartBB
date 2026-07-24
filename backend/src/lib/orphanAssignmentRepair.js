const normalizeActualSeconds = (assignment) => {
  const daily = assignment?.actualDaily;
  if (daily && typeof daily === "object" && Object.keys(daily).length > 0) {
    return Object.values(daily).reduce(
      (sum, hours) => sum + (Number.isFinite(hours) && hours > 0 ? Math.round(hours * 3600) : 0),
      0
    );
  }
  return Number.isFinite(assignment?.actualHours) && assignment.actualHours > 0
    ? Math.round(assignment.actualHours * 3600)
    : 0;
};

const assignmentKey = (assignment) => `${assignment.taskId}\u0000${assignment.resourceId}`;

const normalizeApprovedRows = (rows) =>
  rows.map((row) => ({
    taskId: String(row.taskId || ""),
    resourceId: String(row.resourceId || ""),
    units: Number(row.units),
  }));

const buildOrphanAssignmentRepairManifest = ({ state, approvedRows, sourceHash }) => {
  const tasks = Array.isArray(state?.tasksData) ? state.tasksData : [];
  const resources = Array.isArray(state?.resources) ? state.resources : [];
  const assignments = Array.isArray(state?.assignments) ? state.assignments : [];
  const taskIds = new Set(tasks.map((task) => task.id));
  const resourceIds = new Set(resources.map((resource) => resource.id));
  const approved = normalizeApprovedRows(approvedRows);
  const approvedByKey = new Map(approved.map((row) => [assignmentKey(row), row]));
  const safeCandidates = [];
  const blockedRows = [];
  const unexpectedSafeOrphans = [];

  approved.forEach((row) => {
    const matches = assignments.filter((assignment) => assignmentKey(assignment) === assignmentKey(row));
    if (matches.length !== 1) {
      blockedRows.push({ ...row, reason: matches.length === 0 ? "assignment-missing" : "assignment-duplicate" });
      return;
    }
    const assignment = matches[0];
    if (taskIds.has(row.taskId)) {
      blockedRows.push({ ...row, reason: "task-exists" });
      return;
    }
    if (!resourceIds.has(row.resourceId)) {
      blockedRows.push({ ...row, reason: "resource-missing" });
      return;
    }
    if (!Number.isFinite(row.units) || Number(assignment.units) !== row.units) {
      blockedRows.push({ ...row, reason: "units-changed", actualUnits: assignment.units });
      return;
    }
    if (normalizeActualSeconds(assignment) !== 0) {
      blockedRows.push({ ...row, reason: "actual-facts-present" });
      return;
    }
    safeCandidates.push({
      taskId: row.taskId,
      resourceId: row.resourceId,
      units: row.units,
      actualSeconds: 0,
    });
  });

  assignments.forEach((assignment) => {
    const key = assignmentKey(assignment);
    if (
      !taskIds.has(assignment.taskId) &&
      resourceIds.has(assignment.resourceId) &&
      normalizeActualSeconds(assignment) === 0 &&
      !approvedByKey.has(key)
    ) {
      unexpectedSafeOrphans.push({
        taskId: assignment.taskId,
        resourceId: assignment.resourceId,
        units: Number(assignment.units),
      });
    }
  });

  return {
    version: 1,
    sourceHash: String(sourceHash || ""),
    projectName: String(state?.projectName || ""),
    assignmentCountBefore: assignments.length,
    approvedCount: approved.length,
    safeCandidates,
    blockedRows,
    unexpectedSafeOrphans,
    totalActualSecondsBefore: assignments.reduce((sum, assignment) => sum + normalizeActualSeconds(assignment), 0),
    ready:
      approved.length > 0 &&
      safeCandidates.length === approved.length &&
      blockedRows.length === 0 &&
      unexpectedSafeOrphans.length === 0,
  };
};

const applyOrphanAssignmentRepairManifest = ({ state, approvedRows, sourceHash }) => {
  const manifest = buildOrphanAssignmentRepairManifest({ state, approvedRows, sourceHash });
  const assignments = Array.isArray(state?.assignments) ? state.assignments : [];
  const approvedKeys = new Set(normalizeApprovedRows(approvedRows).map(assignmentKey));
  if (!manifest.ready) {
    const allApprovedRowsAbsent = Array.from(approvedKeys).every(
      (key) => !assignments.some((assignment) => assignmentKey(assignment) === key)
    );
    if (allApprovedRowsAbsent && manifest.blockedRows.every((row) => row.reason === "assignment-missing")) {
      return {
        state,
        manifest,
        applied: false,
        alreadyApplied: true,
        assignmentCountAfter: assignments.length,
        totalActualSecondsAfter: manifest.totalActualSecondsBefore,
      };
    }
    throw new Error(`Orphan assignment repair is blocked: ${JSON.stringify(manifest.blockedRows)}`);
  }

  const nextAssignments = assignments.filter((assignment) => !approvedKeys.has(assignmentKey(assignment)));
  const totalActualSecondsAfter = nextAssignments.reduce(
    (sum, assignment) => sum + normalizeActualSeconds(assignment),
    0
  );
  if (totalActualSecondsAfter !== manifest.totalActualSecondsBefore) {
    throw new Error("Orphan assignment repair changed actual work totals.");
  }

  return {
    state: { ...state, assignments: nextAssignments },
    manifest,
    applied: true,
    alreadyApplied: false,
    assignmentCountAfter: nextAssignments.length,
    totalActualSecondsAfter,
  };
};

module.exports = {
  applyOrphanAssignmentRepairManifest,
  buildOrphanAssignmentRepairManifest,
};
