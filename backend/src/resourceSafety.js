const normalizeText = (value) => String(value || "").trim();

const normalizeNameKey = (value) =>
  normalizeText(value)
    .toLowerCase()
    .replace(/ё/g, "е")
    .replace(/[^a-zа-я0-9]+/gi, " ")
    .replace(/\s+/g, " ")
    .trim();

const getResourceName = (resource) =>
  normalizeText(`${resource?.firstName || ""} ${resource?.lastName || ""}`) ||
  normalizeText(resource?.nickname) ||
  "Без имени";

const sumActualHours = (assignment) => {
  const aggregateHours = Number(assignment?.actualHours) || 0;
  const daily = assignment?.actualDaily;
  if (daily && typeof daily === "object" && !Array.isArray(daily)) {
    const dailyHours = Object.values(daily).reduce((sum, value) => sum + (Number(value) || 0), 0);
    return Math.max(aggregateHours, dailyHours);
  }
  return aggregateHours;
};

const sameCalendar = (left, right) => {
  if (!left || !right) return false;
  const normalize = (calendar) => ({
    workingDays: [...(calendar.workingDays || [])].map(Number).sort((a, b) => a - b),
    workingHoursPerDay: Number(calendar.workingHoursPerDay) || 0,
    exceptions: [...(calendar.exceptions || [])]
      .map((exception) => ({ ...exception }))
      .sort((a, b) => JSON.stringify(a).localeCompare(JSON.stringify(b))),
  });
  return JSON.stringify(normalize(left)) === JSON.stringify(normalize(right));
};

const mergeAliases = (source, target) => {
  const canonicalTargetNames = new Set([
    normalizeNameKey(`${target.firstName || ""} ${target.lastName || ""}`),
    normalizeNameKey(target.nickname),
  ]);
  const merged = new Map();
  [
    ...(Array.isArray(target.aliases) ? target.aliases : []),
    getResourceName(source),
    normalizeText(source.nickname),
    ...(Array.isArray(source.aliases) ? source.aliases : []),
  ].forEach((alias) => {
    const trimmed = normalizeText(alias);
    const key = normalizeNameKey(trimmed);
    if (!key || canonicalTargetNames.has(key) || merged.has(key)) return;
    merged.set(key, trimmed);
  });
  return Array.from(merged.values());
};

const buildResourceUsageSummary = (state, resourceId) => {
  const assignments = (state.assignments || []).filter((assignment) => assignment.resourceId === resourceId);
  const assignedTaskIds = new Set(assignments.map((assignment) => assignment.taskId));
  (state.tasksData || []).forEach((task) => {
    if ((task.assignedResources || []).includes(resourceId)) assignedTaskIds.add(task.id);
  });
  const tasksById = new Map((state.tasksData || []).map((task) => [task.id, task]));
  const assignedTasks = Array.from(assignedTaskIds).map((taskId) => tasksById.get(taskId) || null);
  const payments = (state.resourcePayments || []).filter((payment) => payment.resourceId === resourceId);
  const administrativeNorms = (state.administrativeWorkloadNorms || [])
    .filter((norm) => norm.resourceId === resourceId);
  const administrativeFacts = (state.administrativeWorkloadFacts || [])
    .filter((fact) => fact.resourceId === resourceId);
  return {
    assignedTaskCount: assignedTaskIds.size,
    assignedTaskNames: Array.from(assignedTaskIds).map((taskId) => tasksById.get(taskId)?.name || taskId),
    completedTaskCount: assignedTasks.filter((task) => task?.status === "done").length,
    actualHours: assignments.reduce((sum, assignment) => sum + sumActualHours(assignment), 0),
    paymentCount: payments.length,
    paymentTotal: payments.reduce((sum, payment) => sum + (Number(payment.amount) || 0), 0),
    administrativeNormCount: administrativeNorms.length,
    administrativeFactCount: administrativeFacts.length,
    administrativeActualHours: administrativeFacts.reduce(
      (sum, fact) => sum + (Number(fact.hours) || 0),
      0
    ),
  };
};

const buildDeletePlan = (state, resourceId) => {
  const resource = (state.resources || []).find((item) => item.id === resourceId) || null;
  if (!resource) {
    return { kind: "delete", canApply: false, code: "RESOURCE_NOT_FOUND", resource: null, changes: {} };
  }
  const usage = buildResourceUsageSummary(state, resourceId);
  const cleanup = {
    rateCount: (state.resourceRates || []).filter((entry) => entry.resourceId === resourceId).length,
    loadCount: (state.resourceLoads || []).filter((entry) => entry.resourceId === resourceId).length,
    calendarCount: (state.resourceCalendars || []).filter((entry) => entry.resourceId === resourceId).length,
  };
  const canApply =
    usage.assignedTaskCount === 0 &&
    usage.actualHours === 0 &&
    usage.paymentCount === 0;
  const administrativeDataCount = usage.administrativeNormCount + usage.administrativeFactCount;
  const canDeleteAdministrativeData = administrativeDataCount === 0;
  const canApplyWithAdministrativeData = canApply && canDeleteAdministrativeData;
  return {
    kind: "delete",
    canApply: canApplyWithAdministrativeData,
    code: canApplyWithAdministrativeData ? null : "RESOURCE_DELETE_BLOCKED",
    resource: { id: resource.id, name: getResourceName(resource), isActive: resource.isActive !== false },
    usage,
    cleanup,
    changes: canApplyWithAdministrativeData
      ? {
          resources: { delete: [resourceId] },
          resourceRates: {
            delete: (state.resourceRates || []).filter((entry) => entry.resourceId === resourceId).map((entry) => entry.id),
          },
          resourceLoads: {
            delete: (state.resourceLoads || []).filter((entry) => entry.resourceId === resourceId).map((entry) => entry.id),
          },
          resourceCalendars: { delete: [resourceId] },
        }
      : {},
  };
};

const buildMergePlan = (state, sourceResourceId, targetResourceId) => {
  const resources = state.resources || [];
  const source = resources.find((item) => item.id === sourceResourceId) || null;
  const target = resources.find((item) => item.id === targetResourceId) || null;
  if (!source || !target || sourceResourceId === targetResourceId) {
    return { kind: "merge", canApply: false, code: "RESOURCE_OPERATION_INVALID", conflicts: [], changes: {} };
  }

  const conflicts = [];
  const sourceAssignments = (state.assignments || []).filter((assignment) => assignment.resourceId === sourceResourceId);
  const targetAssignmentTaskIds = new Set(
    (state.assignments || [])
      .filter((assignment) => assignment.resourceId === targetResourceId)
      .map((assignment) => assignment.taskId)
  );
  sourceAssignments.forEach((assignment) => {
    if (targetAssignmentTaskIds.has(assignment.taskId)) {
      conflicts.push({ kind: "assignment", key: assignment.taskId, message: "Оба сотрудника назначены на одну задачу." });
    }
  });
  const sourceAdministrativeNorms = (state.administrativeWorkloadNorms || [])
    .filter((norm) => norm.resourceId === sourceResourceId);
  const sourceAdministrativeFacts = (state.administrativeWorkloadFacts || [])
    .filter((fact) => fact.resourceId === sourceResourceId);
  if (sourceAdministrativeNorms.length > 0 || sourceAdministrativeFacts.length > 0) {
    conflicts.push({
      kind: "administrative-workload",
      key: sourceResourceId,
      message: "У сотрудника есть нормы или факты админки; сначала перенесите их вручную.",
    });
  }

  const buildHistoryTransfer = ({ entries, valueKey, kind }) => {
    const sourceEntries = entries.filter((entry) => entry.resourceId === sourceResourceId);
    const targetByDate = new Map(
      entries
        .filter((entry) => entry.resourceId === targetResourceId)
        .map((entry) => [String(entry.effectiveDate || ""), entry])
    );
    const upsert = [];
    const remove = [];
    sourceEntries.forEach((entry) => {
      const targetEntry = targetByDate.get(String(entry.effectiveDate || ""));
      if (!targetEntry) {
        upsert.push({ ...entry, resourceId: targetResourceId });
        return;
      }
      if (Number(targetEntry[valueKey]) !== Number(entry[valueKey])) {
        conflicts.push({
          kind,
          key: String(entry.effectiveDate || "без даты"),
          message: "На одну дату сохранены разные значения.",
        });
        return;
      }
      remove.push(entry.id);
    });
    return { upsert, delete: remove };
  };

  const rates = buildHistoryTransfer({ entries: state.resourceRates || [], valueKey: "hourlyRate", kind: "rate" });
  const loads = buildHistoryTransfer({ entries: state.resourceLoads || [], valueKey: "maxUnits", kind: "load" });
  const sourceCalendar = (state.resourceCalendars || []).find((item) => item.resourceId === sourceResourceId) || null;
  const targetCalendar = (state.resourceCalendars || []).find((item) => item.resourceId === targetResourceId) || null;
  if (sourceCalendar && targetCalendar && !sameCalendar(sourceCalendar, targetCalendar)) {
    conflicts.push({ kind: "calendar", key: sourceResourceId, message: "Календари сотрудников различаются." });
  }

  const canApply = conflicts.length === 0;
  const tasks = (state.tasksData || [])
    .filter((task) => (task.assignedResources || []).includes(sourceResourceId))
    .map((task) => ({
      ...task,
      assignedResources: Array.from(
        new Set((task.assignedResources || []).map((id) => (id === sourceResourceId ? targetResourceId : id)))
      ),
    }));
  const payments = (state.resourcePayments || [])
    .filter((payment) => payment.resourceId === sourceResourceId)
    .map((payment) => ({ ...payment, resourceId: targetResourceId }));

  return {
    kind: "merge",
    canApply,
    code: canApply ? null : "RESOURCE_MERGE_BLOCKED",
    source: { id: source.id, name: getResourceName(source) },
    target: { id: target.id, name: getResourceName(target) },
    usage: buildResourceUsageSummary(state, sourceResourceId),
    targetUsage: buildResourceUsageSummary(state, targetResourceId),
    transfer: {
      taskCount: tasks.length,
      assignmentCount: sourceAssignments.length,
      paymentCount: payments.length,
      rateCount: (state.resourceRates || []).filter((entry) => entry.resourceId === sourceResourceId).length,
      loadCount: (state.resourceLoads || []).filter((entry) => entry.resourceId === sourceResourceId).length,
      calendarCount: sourceCalendar ? 1 : 0,
    },
    conflicts,
    changes: canApply
      ? {
          resources: {
            delete: [sourceResourceId],
            upsert: [{ ...target, aliases: mergeAliases(source, target) }],
          },
          tasks: { upsert: tasks },
          assignments: {
            delete: sourceAssignments.map((assignment) => ({
              taskId: assignment.taskId,
              resourceId: sourceResourceId,
            })),
            upsert: sourceAssignments.map((assignment) => ({ ...assignment, resourceId: targetResourceId })),
          },
          resourceRates: rates,
          resourceLoads: loads,
          resourcePayments: { upsert: payments },
          resourceCalendars: sourceCalendar
            ? {
                delete: [sourceResourceId],
                ...(targetCalendar ? {} : { upsert: [{ ...sourceCalendar, resourceId: targetResourceId }] }),
              }
            : {},
        }
      : {},
  };
};

const buildResourceOperationPlan = (state, operation) => {
  if (operation?.type === "delete") {
    return buildDeletePlan(state, normalizeText(operation.resourceId));
  }
  if (operation?.type === "merge") {
    return buildMergePlan(
      state,
      normalizeText(operation.sourceResourceId),
      normalizeText(operation.targetResourceId)
    );
  }
  return { kind: "unknown", canApply: false, code: "RESOURCE_OPERATION_INVALID", changes: {} };
};

module.exports = {
  buildResourceOperationPlan,
  buildResourceUsageSummary,
};
