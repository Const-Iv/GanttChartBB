const { isDeepStrictEqual } = require("node:util");

const FULL_ACCESS = Object.freeze({ kind: "full" });
const NO_ACCESS = Object.freeze({ kind: "projects", projects: Object.freeze([]) });
const SECTION_IDS = new Set(["gantt", "timeline"]);
const PROJECT_READER_SECTIONS = Object.freeze(["gantt", "timeline", "dict", "budget", "planning", "analytics"]);
const isProjectReaderGrant = (grant) => grant?.mode === "view" && Array.isArray(grant.sections)
  && grant.sections.length === PROJECT_READER_SECTIONS.length
  && PROJECT_READER_SECTIONS.every((section) => grant.sections.includes(section));
const isRecord = (value) => value !== null && typeof value === "object" && !Array.isArray(value);
const hasOnlyKeys = (value, keys) => isRecord(value) && Object.keys(value).every((key) => keys.includes(key));

const parseAccountAccess = (value) => {
  if (value === undefined) return NO_ACCESS;
  if (hasOnlyKeys(value, ["kind"]) && value.kind === "full") return FULL_ACCESS;
  if (!hasOnlyKeys(value, ["kind", "projects"]) || value.kind !== "projects" || !Array.isArray(value.projects)) {
    throw new Error("Invalid account access configuration.");
  }
  const seen = new Set();
  const projects = value.projects.map((grant) => {
    if (!hasOnlyKeys(grant, ["projectId", "mode", "sections"]) || typeof grant.projectId !== "string"
      || !/^[A-Za-z0-9._:-]{1,200}$/.test(grant.projectId)
      || !["view", "edit"].includes(grant.mode) || !Array.isArray(grant.sections) || !grant.sections.length
      || (grant.sections.some((section) => !SECTION_IDS.has(section)) && !isProjectReaderGrant(grant)) || seen.has(grant.projectId)
      || new Set(grant.sections).size !== grant.sections.length) {
      throw new Error("Invalid project access grant.");
    }
    seen.add(grant.projectId);
    return Object.freeze({ projectId: grant.projectId, mode: grant.mode, sections: Object.freeze([...grant.sections].sort()) });
  });
  return Object.freeze({ kind: "projects", projects: Object.freeze(projects) });
};

const getProjectGrant = (access, projectId) => {
  if (typeof projectId !== "string" || !projectId.trim() || projectId !== projectId.trim()) return null;
  return access?.kind === "full" ? { projectId, mode: "edit", sections: [...SECTION_IDS] }
    : access?.projects?.find((grant) => grant.projectId === projectId) ?? null;
};

const denyProjectAccess = (res, code = "PROJECT_ACCESS_DENIED") => res.status(403).json({
  error: code === "PROJECT_READ_ONLY" ? "У вас доступ только для просмотра. Для внесения изменений обратитесь к администратору."
    : code === "SECTION_ACCESS_DENIED" ? "У вас нет доступа к этому разделу. Обратитесь к администратору."
      : "У вас нет доступа к этому проекту. Обратитесь к администратору.",
  code,
});

const TASK_FIELDS = ["id", "name", "startDate", "duration", "dependencies", "status", "groupId", "parentId", "isParent", "isMilestone", "isCollapsed", "level", "order", "taskTypeId", "workUnits", "work", "workPlan", "planningHistory", "remainingHours", "remainingUnits", "assignedResources", "manualStartDay", "constraintMetadata", "constraintType", "constraintDate", "progress", "actualStart", "actualFinish", "breakDates", "manualWorkingDates", "plannedDailyHours", "segments", "earlyStart", "earlyFinish", "lateStart", "lateFinish", "float", "isCritical"];
const pick = (value, keys) => Object.fromEntries(keys.filter((key) => Object.hasOwn(value, key)).map((key) => [key, value[key]]));

// Sections are storage boundaries, not UI tabs. Project only the dependencies of the permitted views.
const projectVisibleSections = (sections, grant) => {
  if (isProjectReaderGrant(grant)) return sections;
  const result = {};
  for (const [name, section] of Object.entries(sections)) {
    if (name === "shell") result.shell = pick(section, ["projectName", "projectStartDate", "reportingTimezone", "planningPolicy"]);
    if (name === "schedule") result.schedule = {
      ...pick(section, ["groups", "workNorms", "resourceLoads", "administrativeWorkloadNorms", "administrativeWorkloadFacts", "resourceCalendars"]),
      tasksData: (section.tasksData ?? []).map((task) => pick(task, TASK_FIELDS)),
      resources: (section.resources ?? []).map((resource) => pick(resource, ["id", "firstName", "lastName", "nickname", "roleId", "color", "maxUnits", "hourlyRate", "isActive"])),
      assignments: (section.assignments ?? []).map((assignment) => pick(assignment, ["taskId", "resourceId", "units", "actualHours", "actualDaily"])),
    };
    if (name === "catalog") result.catalog = { ...pick(section, ["roles", "taskTypes", "resourceRates"]), epicTemplates: [] };
    if (name === "budget") result.budget = {
      resourcePayments: [], importHistory: [],
      serviceExpenses: grant.sections.includes("timeline") ? (section.serviceExpenses ?? []).map((expense) => pick(expense, ["id", "name", "date", "amount", "kind"])) : [],
    };
    if (name === "reporting") result.reporting = {
      ...pick(section, grant.sections.includes("timeline") ? ["reportingPeriods", "weeklyProfile"] : []),
      weeklyReportHistory: [], weeklyReportLineConfig: [],
    };
  }
  return result;
};

const allowedPatch = (body, current) => {
  const assignments = new Map((current.assignments ?? []).map((row) => [`${row.taskId}\0${row.resourceId}`, row]));
  if (!hasOnlyKeys(body, ["project", "changes", "write"]) || !hasOnlyKeys(body.project, ["name", "startDate", "viewState", "planningPolicy"])
    || !hasOnlyKeys(body.changes, ["tasks", "groups", "assignments"])) return false;
  if (Object.hasOwn(body.project, "planningPolicy") && !isDeepStrictEqual(body.project.planningPolicy, current.planningPolicy)) return false;
  const allowed = { tasks: TASK_FIELDS, groups: ["id", "name", "color", "isCollapsed", "order"], assignments: ["taskId", "resourceId", "units", "actualHours", "actualDaily", "actualProvenance"] };
  for (const [entity, patch] of Object.entries(body.changes)) {
    if (!hasOnlyKeys(patch, ["upsert", "delete"]) || (patch.upsert !== undefined && !Array.isArray(patch.upsert))
      || (patch.delete !== undefined && !Array.isArray(patch.delete))) return false;
    if ((patch.upsert ?? []).some((row) => !hasOnlyKeys(row, allowed[entity]))) return false;
  }
  // Never allow an editor to manufacture or erase import attribution hidden from their view.
  for (const assignment of body.changes.assignments?.upsert ?? []) {
    const stored = assignments.get(`${assignment.taskId}\0${assignment.resourceId}`);
    if (Object.hasOwn(assignment, "actualProvenance") && !isDeepStrictEqual(assignment.actualProvenance, stored?.actualProvenance)) return false;
  }
  return true;
};

// Only audited read routes belong here. Object reads also require an owned database row.
const PROJECT_READER_COLLECTIONS = new Set(["/state", "/state/revision", "/state/workspace", "/saves", "/scenarios", "/plans", "/period-plans", "/pm-plans", "/pm-plans/kpi", "/period-replans"]);
const PROJECT_READER_OBJECTS = /^\/(saves|scenarios|plans|period-plans|pm-plans|period-replans|planning-optimization-runs)\/([^/]+)(?:\/(workspace|download|breakdown|result|rollback-availability))?$/;
const PROJECT_READER_SUFFIXES = { saves: new Set(["", "workspace", "download"]), scenarios: new Set([""]), plans: new Set([""]), "period-plans": new Set([""]), "pm-plans": new Set(["", "breakdown"]), "period-replans": new Set(["result", "rollback-availability"]), "planning-optimization-runs": new Set([""]) };

const createProjectAccessGuard = ({ authEnabled, loadState, projectExists, projectObjectExists }) => (req, res, next) => {
  const access = authEnabled ? req.auth?.access ?? NO_ACCESS : FULL_ACCESS;
  req.projectAccess = access;
  if (access.kind === "full") return next();
  if (req.method === "GET" && req.path.replace(/\/$/, "") === "/projects") return next();
  const grant = getProjectGrant(access, req.query.projectId);
  if (!grant) return denyProjectAccess(res);
  req.projectGrant = grant;
  if (isProjectReaderGrant(grant)) {
    if (req.method !== "GET" && req.method !== "HEAD") return denyProjectAccess(res, "PROJECT_READ_ONLY");
    if (!projectExists?.(grant.projectId)) return denyProjectAccess(res);
    const path = req.path.replace(/\/$/, "");
    if (PROJECT_READER_COLLECTIONS.has(path)) return next();
    const match = PROJECT_READER_OBJECTS.exec(path);
    if (match && PROJECT_READER_SUFFIXES[match[1]].has(match[3] ?? "")) {
      let id;
      try { id = decodeURIComponent(match[2]); } catch { return denyProjectAccess(res); }
      if (projectObjectExists?.(match[1], id, grant.projectId)) return next();
      return denyProjectAccess(res);
    }
    return denyProjectAccess(res, "SECTION_ACCESS_DENIED");
  }
  if (req.method === "GET" && ["/state", "/state/revision"].includes(req.path.replace(/\/$/, ""))) return next();
  if (grant.mode === "edit" && grant.sections.includes("gantt") &&
    ((req.method === "GET" && /^\/state\/manual-move\/manual-move-[0-9a-f-]{36}$/u.test(req.path)) ||
     (req.method === "POST" && /^\/state\/manual-move\/manual-move-[0-9a-f-]{36}\/close$/u.test(req.path)))) return next();
  if (req.method === "PATCH" && req.path.replace(/\/$/, "") === "/state") {
    if (grant.mode !== "edit") return denyProjectAccess(res, "PROJECT_READ_ONLY");
    // Timeline is an overview; plan mutations belong to the Gantt editor.
    if (!grant.sections.includes("gantt")) return denyProjectAccess(res, "SECTION_ACCESS_DENIED");
    const state = loadState(grant.projectId);
    if (!state) return denyProjectAccess(res);
    if (!allowedPatch(req.body, state)) return denyProjectAccess(res, "SECTION_ACCESS_DENIED");
    const assignments = new Map((state.assignments ?? []).map((row) => [`${row.taskId}\0${row.resourceId}`, row]));
    for (const assignment of req.body.changes.assignments?.upsert ?? []) {
      const stored = assignments.get(`${assignment.taskId}\0${assignment.resourceId}`);
      if (stored?.actualProvenance !== undefined) assignment.actualProvenance = stored.actualProvenance;
    }
    return next();
  }
  return denyProjectAccess(res, "SECTION_ACCESS_DENIED");
};

module.exports = { FULL_ACCESS, NO_ACCESS, PROJECT_READER_SECTIONS, isProjectReaderGrant, parseAccountAccess, getProjectGrant, denyProjectAccess, projectVisibleSections, createProjectAccessGuard };
