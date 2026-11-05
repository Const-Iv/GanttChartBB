import { describe, it, expect } from "vitest";
import { canAccessProjectSection, parseClientAccess, resolveAccessLocation, accessSessionKey, PROJECT_READER_SECTIONS, isProjectReaderGrant, getClientProjectGrant, resolveRequestedProjectTab } from "./projectAccess";
const policy = parseClientAccess({ kind: "projects", projects: [{ projectId: "allowed", mode: "view", sections: ["gantt", "timeline"] }] });
describe("client project permissions", () => {
  it("adds reader deep links without changing existing owner or two-section hydration", () => {
    const reader = parseClientAccess({ kind: "projects", projects: [{ projectId: "allowed", mode: "view", sections: [...PROJECT_READER_SECTIONS] }] });
    for (const access of [{ kind: "full" } as const, policy, reader]) {
      for (const tab of ["gantt", "timeline", "budget", "planning", "analytics"]) expect(resolveRequestedProjectTab(access, "allowed", tab)).toBe(tab);
      expect(resolveRequestedProjectTab(access, "allowed", "tasks")).toBe("gantt");
      expect(resolveRequestedProjectTab(access, "allowed", "unknown")).toBe(null);
    }
    for (const tab of ["dict", "team", "services", "scenarios"]) {
      expect(resolveRequestedProjectTab(reader, "allowed", tab)).toBe(tab);
      expect(resolveRequestedProjectTab(reader, "hidden", tab)).toBe(null);
      expect(resolveRequestedProjectTab({ kind: "full" }, "allowed", tab)).toBe(null);
      expect(resolveRequestedProjectTab(policy, "allowed", tab)).toBe(null);
    }
  });
  it("allows all known project views only for the complete project reader grant", () => {
    const reader = parseClientAccess({ kind: "projects", projects: [{ projectId: "allowed", mode: "view", sections: [...PROJECT_READER_SECTIONS] }] });
    expect(isProjectReaderGrant(getClientProjectGrant(reader, "allowed"))).toBe(true);
    for (const section of [...PROJECT_READER_SECTIONS, "team", "services", "scenarios", "tasks"]) expect(canAccessProjectSection(reader, "allowed", section)).toBe(true);
    for (const section of ["workload", "access", "unknown"]) expect(canAccessProjectSection(reader, "allowed", section)).toBe(false);
    expect(canAccessProjectSection(reader, "hidden", "budget")).toBe(false);
    expect(canAccessProjectSection(policy, "allowed", "budget")).toBe(false);
    expect(accessSessionKey("same", reader)).not.toBe(accessSessionKey("same", policy));
    for (const [mode, sections] of [["edit", PROJECT_READER_SECTIONS], ["view", ["budget"]], ["view", [...PROJECT_READER_SECTIONS, "unknown"]], ["view", [...PROJECT_READER_SECTIONS, "gantt"]]]) expect(parseClientAccess({ kind: "projects", projects: [{ projectId: "allowed", mode, sections }] })).toEqual({ kind: "projects", projects: [] });
  });
  it("never treats missing or unknown permissions as full access", () => {
    for (const value of [null, undefined, {}, { kind: "admin" }, { kind: "full", unknown: true }, { kind: "projects", projects: [{ projectId: "allowed", mode: "view", sections: ["budget"] }] }]) expect(canAccessProjectSection(parseClientAccess(value), "allowed", "gantt")).toBe(false);
  });
  it("keeps section and project limits independent of editing mode", () => {
    expect(canAccessProjectSection(policy, "allowed", "gantt")).toBe(true);
    expect(canAccessProjectSection(policy, "hidden", "gantt")).toBe(false);
    expect(canAccessProjectSection(policy, "allowed", "budget")).toBe(false);
    expect(accessSessionKey("owner", policy)).not.toBe(accessSessionKey("viewer", policy));
    expect(accessSessionKey("same-account", { kind: "full" })).not.toBe(accessSessionKey("same-account", policy));
  });
  it("rejects ambiguous routes and global tools, preserving allowed legacy links", () => {
    for (const [path, query] of [["/gant/p/allowed/", "projectId=hidden"], ["/gant/", "projectId=allowed&projectId=hidden"], ["/gant/workload/", ""], ["/gant/workload/", "projectId=allowed"], ["/gant/p/allowed/", "new=1"]]) expect(resolveAccessLocation(path, new URLSearchParams(query), "/gant").invalid).toBe(true);
    expect(resolveAccessLocation("/gant/p/allowed/", new URLSearchParams("tab=tasks"), "/gant")).toEqual({ invalid: false, projectId: "allowed", section: "gantt" });
  });
});
