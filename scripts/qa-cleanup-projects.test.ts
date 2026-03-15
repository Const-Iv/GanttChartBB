import { describe, expect, it, vi } from "vitest";

import {
  buildProjectApiUrls,
  cleanupQaProjectsViaApi,
  parseArgs,
  resolveQaProjectCandidates,
} from "./qa-cleanup-projects.mjs";

describe("qa-cleanup-projects", () => {
  it("parses supported flags", () => {
    const parsed = parseArgs(["--base-url", "http://127.0.0.1:3000/gant", "--include-legacy", "--dry-run"]);
    expect(parsed).toEqual({
      baseUrl: "http://127.0.0.1:3000/gant",
      backendOrigin: null,
      includeLegacy: true,
      dryRun: true,
      help: false,
    });
  });

  it("builds list/delete roots for origin and basePath", () => {
    expect(buildProjectApiUrls("https://vibe.bbooster.io/gant/")).toEqual([
      "https://vibe.bbooster.io/api/projects",
      "https://vibe.bbooster.io/gant/api/projects",
    ]);
  });

  it("adds localhost backend origins for local cleanup", () => {
    expect(buildProjectApiUrls("http://127.0.0.1:3000/gant")).toContain("http://127.0.0.1:4000/api/projects");
    expect(buildProjectApiUrls("http://127.0.0.1:3000/gant")).toContain("http://127.0.0.1:4000/gant/api/projects");
  });

  it("filters current and optional legacy QA names", () => {
    const items = [
      { id: "1", name: "Codex QA project 1" },
      { id: "2", name: "QA project legacy" },
      { id: "3", name: "Реальный проект" },
    ];
    expect(resolveQaProjectCandidates(items).map((item) => item.id)).toEqual(["1"]);
    expect(resolveQaProjectCandidates(items, { includeLegacy: true }).map((item) => item.id)).toEqual(["1", "2"]);
  });

  it("deletes matched QA projects through API endpoints", async () => {
    const fetchImpl = vi.fn(async (input: string, init?: RequestInit) => {
      const method = init?.method ?? "GET";
      if (method === "GET" && input === "https://vibe.bbooster.io/api/projects") {
        return new Response(
          JSON.stringify({
            items: [
              { id: "project-1", name: "Codex QA project 123" },
              { id: "project-2", name: "Customer project" },
            ],
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      if (method === "DELETE" && input === "https://vibe.bbooster.io/api/projects/project-1") {
        return new Response(JSON.stringify({ success: true }), { status: 200 });
      }
      return new Response("not-found", { status: 404 });
    });

    const result = await cleanupQaProjectsViaApi({
      baseUrl: "https://vibe.bbooster.io/gant",
      fetchImpl,
    });

    expect(result.candidates.map((item) => item.id)).toEqual(["project-1"]);
    expect(result.deleted).toEqual(["project-1"]);
  });

  it("continues past frontend 404 and deletes through local backend origin", async () => {
    const fetchImpl = vi.fn(async (input: string, init?: RequestInit) => {
      const method = init?.method ?? "GET";
      if (method === "GET" && input === "http://127.0.0.1:4000/api/projects") {
        return new Response(
          JSON.stringify({
            items: [{ id: "project-1", name: "QA debug 1" }],
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      if (method === "GET") {
        return new Response("not-found", { status: 404 });
      }
      if (method === "DELETE" && input === "http://127.0.0.1:4000/api/projects/project-1") {
        return new Response(JSON.stringify({ success: true }), { status: 200 });
      }
      return new Response("not-found", { status: 404 });
    });

    const result = await cleanupQaProjectsViaApi({
      baseUrl: "http://127.0.0.1:3000/gant",
      includeLegacy: true,
      fetchImpl,
    });

    expect(result.deleted).toEqual(["project-1"]);
  });

  it("supports dry-run with legacy prefixes", async () => {
    const fetchImpl = vi.fn(async () =>
      new Response(
        JSON.stringify({
          items: [
            { id: "project-1", name: "QA debug 1" },
            { id: "project-2", name: "QA project 2" },
          ],
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      ));

    const result = await cleanupQaProjectsViaApi({
      baseUrl: "http://127.0.0.1:3000/gant",
      includeLegacy: true,
      dryRun: true,
      fetchImpl,
    });

    expect(result.candidates).toHaveLength(2);
    expect(result.deletedCount).toBe(0);
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });
});
