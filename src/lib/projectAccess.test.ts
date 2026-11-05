import { describe, it, expect } from "vitest";
import { canAccessProjectSection, parseClientAccess, resolveAccessLocation, accessSessionKey } from "./projectAccess";
const policy = parseClientAccess({ kind: "projects", projects: [{ projectId: "allowed", mode: "view", sections: ["gantt", "timeline"] }] });
describe("client project permissions", () => {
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
