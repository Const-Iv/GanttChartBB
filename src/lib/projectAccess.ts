export const PROJECT_READER_SECTIONS = ["gantt", "timeline", "dict", "budget", "planning", "analytics"] as const;
export type ProjectSection = typeof PROJECT_READER_SECTIONS[number];
export type ProjectAccessGrant = { projectId: string; mode: "view" | "edit"; sections: ProjectSection[] };
export const isProjectReaderGrant = (grant: ProjectAccessGrant | null | undefined): boolean => grant?.mode === "view"
  && grant.sections.length === PROJECT_READER_SECTIONS.length
  && PROJECT_READER_SECTIONS.every(section => grant.sections.some(allowed => allowed === section));
const PROJECT_READER_ROUTES = new Set<string>([...PROJECT_READER_SECTIONS, "tasks", "team", "services", "scenarios"]);
export type AccountAccess = { kind: "full" } | { kind: "projects"; projects: ProjectAccessGrant[] };
export const NO_PROJECT_ACCESS: AccountAccess = { kind: "projects", projects: [] };
export const PROJECT_ACCESS_EVENT = "gantt:project-access-required";
export const READ_ONLY_MESSAGE = "У вас доступ только для просмотра. Для внесения изменений обратитесь к администратору.";
export const SECTION_ACCESS_MESSAGE = "У вас нет доступа к этому разделу. Обратитесь к администратору.";
export const PROJECT_ACCESS_MESSAGE = "У вас нет доступа к этому проекту. Обратитесь к администратору.";

export const parseClientAccess = (value: unknown): AccountAccess => {
  if (!value || typeof value !== "object" || Array.isArray(value)) return NO_PROJECT_ACCESS;
  const record = value as Record<string, unknown>;
  if (record.kind === "full" && Object.keys(record).length === 1) return { kind: "full" };
  if (record.kind !== "projects" || Object.keys(record).some(key => !["kind", "projects"].includes(key)) || !Array.isArray(record.projects)) return NO_PROJECT_ACCESS;
  const projects: ProjectAccessGrant[] = [];
  for (const entry of record.projects) {
    if (!entry || typeof entry !== "object" || Object.keys(entry).some(key => !["projectId", "mode", "sections"].includes(key)) || typeof entry.projectId !== "string" || !/^[A-Za-z0-9._:-]{1,200}$/.test(entry.projectId)
      || !["view", "edit"].includes(entry.mode) || !Array.isArray(entry.sections) || !entry.sections.length
      || entry.sections.some((section: unknown) => !PROJECT_READER_SECTIONS.some(known => known === section))
      || (entry.sections.some((section: unknown) => section !== "gantt" && section !== "timeline") && !(entry.mode === "view" && entry.sections.length === PROJECT_READER_SECTIONS.length && PROJECT_READER_SECTIONS.every(known => entry.sections.includes(known))))
      || new Set(entry.sections).size !== entry.sections.length || projects.some(grant => grant.projectId === entry.projectId)) return NO_PROJECT_ACCESS;
    projects.push({ projectId: entry.projectId, mode: entry.mode, sections: entry.sections });
  }
  return { kind: "projects", projects };
};

export const getClientProjectGrant = (access: AccountAccess, projectId: string): ProjectAccessGrant | null =>
  access.kind === "full" ? { projectId, mode: "edit", sections: ["gantt", "timeline"] }
    : access.projects.find(grant => grant.projectId === projectId) ?? null;

export const canAccessProjectSection = (access: AccountAccess, projectId: string, section: string): boolean => {
  if (access.kind === "full") return true;
  const grant = getClientProjectGrant(access, projectId);
  if (isProjectReaderGrant(grant)) return PROJECT_READER_ROUTES.has(section);
  return grant?.sections.some(allowed => allowed === section) ?? false;
};

export type ProjectViewTab = ProjectSection | "team" | "services" | "scenarios";
export const resolveRequestedProjectTab = (access: AccountAccess, projectId: string, raw: string | null): ProjectViewTab | null => {
  const tab = raw === "tasks" ? "gantt" : raw;
  // Preserve the existing owner's URL hydration contract. Only the new reader
  // gains additional deep links; this must not change editor initialization.
  if (tab && ["gantt", "timeline", "budget", "planning", "analytics"].includes(tab)) return tab as ProjectViewTab;
  return tab && isProjectReaderGrant(getClientProjectGrant(access, projectId)) && PROJECT_READER_ROUTES.has(tab)
    ? tab as ProjectViewTab : null;
};

export const accessSessionKey = (username: string | null, access: AccountAccess) => JSON.stringify([username, access]);
export const viewerPreferencesKey = (username: string | null, projectId: string) => `ganttbb:viewer:${encodeURIComponent((username ?? "").toLowerCase())}:${encodeURIComponent(projectId)}`;

export const resolveAccessLocation = (pathname: string, query: URLSearchParams, basePath: string) => {
  const route = basePath && pathname.startsWith(basePath + "/") ? pathname.slice(basePath.length) : pathname;
  const parts = route.split("/").filter(Boolean);
  let pathId: string | null = null;
  try { pathId = parts[0] === "p" && parts[1] ? decodeURIComponent(parts[1]) : null; } catch { return { invalid: true, projectId: null, section: null }; }
  const queryIds = query.getAll("projectId");
  const invalid = queryIds.length > 1 || (pathId !== null && queryIds.length === 1 && queryIds[0] !== pathId);
  const projectId = queryIds[0] ?? pathId;
  const rawSection = query.get("tab");
  const section = rawSection === "tasks" ? "gantt" : rawSection;
  const knownRoute = parts.length === 0 || (parts.length === 2 && parts[0] === "p" && pathId !== null);
  return { invalid: invalid || query.get("new") === "1" || !knownRoute, projectId, section };
};
