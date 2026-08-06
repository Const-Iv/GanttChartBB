import { describe, expect, it } from "vitest";

import { shouldShowAuthLogout } from "./authLogoutVisibility";

const isVisible = (
  pathname: string,
  query = "",
  basePath = "/gant",
) => shouldShowAuthLogout({
  pathname,
  searchParams: new URLSearchParams(query),
  basePath,
});

describe("auth logout visibility", () => {
  it("shows logout only on the projects-list root", () => {
    expect(isVisible("/gant/")).toBe(true);
    expect(isVisible("/gant")).toBe(true);
    expect(isVisible("/gant/", "status=active&owner=me")).toBe(true);
    expect(isVisible("/", "", "")).toBe(true);
    expect(isVisible("/", "", "/gant")).toBe(true);
  });

  it("hides logout on project path routes", () => {
    expect(isVisible("/gant/p/project-1/")).toBe(false);
    expect(isVisible("/gant/p/project-1/", "tab=budget")).toBe(false);
  });

  it("hides logout on legacy project query routes", () => {
    expect(isVisible("/gant/", "projectId=project-1")).toBe(false);
    expect(isVisible("/gant/", "projectId=%20project-1%20")).toBe(false);
    expect(isVisible("/gant/", "new=1")).toBe(false);
    expect(isVisible("/gant/", "new=1&name=New+project")).toBe(false);
  });

  it("keeps empty legacy values on the projects list", () => {
    expect(isVisible("/gant/", "projectId=")).toBe(true);
    expect(isVisible("/gant/", "projectId=%20%20&new=0")).toBe(true);
  });

  it("hides logout on workload and design-review routes", () => {
    expect(isVisible("/gant/workload/")).toBe(false);
    expect(isVisible("/gant/design-review/logout-scope/")).toBe(false);
  });

  it("does not strip a merely similar base-path prefix", () => {
    expect(isVisible("/gant-other/", "", "/gant")).toBe(false);
    expect(isVisible("/gantt/", "", "/gant")).toBe(false);
  });
});
