import { describe, expect, it, vi } from "vitest";

import {
  buildProjectApiUrls,
  cleanupQaProjectsViaApi,
  parseArgs,
  resolveQaProjectCandidates,
} from "./qa-cleanup-projects.mjs";

describe("qa-cleanup-projects", () => {
  it("parses supported flags", () => {
    const parsed = parseArgs([
      "--base-url",
      "http://127.0.0.1:3000/gant",
      "--include-legacy",
      "--dry-run",
      "--project-id",
      "codex-qa-project-1",
      "--project-id-file",
      "/tmp/qa-projects.txt",
    ]);
    expect(parsed).toEqual({
      baseUrl: "http://127.0.0.1:3000/gant",
      backendOrigin: null,
      includeLegacy: true,
      dryRun: true,
      help: false,
      projectIds: ["codex-qa-project-1"],
      projectIdFile: "/tmp/qa-projects.txt",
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

  it("authenticates cleanup once and reuses the HttpOnly session cookie", async () => {
    const fetchImpl = vi.fn(async (input: string, init?: RequestInit) => {
      const method = init?.method ?? "GET";
      if (method === "POST" && input === "https://vibe.bbooster.io/api/auth/login") {
        return new Response(JSON.stringify({ authenticated: true }), {
          status: 200,
          headers: { "Set-Cookie": "gantt_session=signed-session; Path=/; HttpOnly" },
        });
      }
      const headers = new Headers(init?.headers);
      if (headers.get("Cookie") !== "gantt_session=signed-session") {
        return new Response("unauthorized", { status: 401 });
      }
      if (method === "DELETE" && input.endsWith("/api/projects/codex-qa-project-1")) {
        return new Response(JSON.stringify({ success: true }), { status: 200 });
      }
      return new Response("not-found", { status: 404 });
    });

    const result = await cleanupQaProjectsViaApi({
      baseUrl: "https://vibe.bbooster.io/gant",
      projectIds: ["codex-qa-project-1"],
      username: "qa-owner",
      password: "qa-password",
      fetchImpl,
    });

    expect(result.deleted).toEqual(["codex-qa-project-1"]);
    expect(fetchImpl).toHaveBeenCalledTimes(2);
  });

  it("continues auth through backend fallback after a frontend transport error", async () => {
    const fetchImpl = vi.fn(async (input: string, init?: RequestInit) => {
      if (new URL(input).origin === "https://frontend.example" && input.endsWith("/auth/login")) {
        throw new Error("frontend unavailable");
      }
      if (input === "http://127.0.0.1:4000/api/auth/login") {
        return new Response(JSON.stringify({ authenticated: true }), {
          status: 200,
          headers: { "Set-Cookie": "gantt_session=signed-session; Path=/; HttpOnly" },
        });
      }
      const headers = new Headers(init?.headers);
      if (headers.get("Cookie") !== "gantt_session=signed-session") {
        return new Response("unauthorized", { status: 401 });
      }
      if (new URL(input).origin !== "http://127.0.0.1:4000") {
        throw new Error("session cookie leaked to a different origin");
      }
      if (init?.method === "DELETE") {
        return new Response(JSON.stringify({ success: true }), { status: 200 });
      }
      return new Response("not-found", { status: 404 });
    });

    const result = await cleanupQaProjectsViaApi({
      baseUrl: "https://frontend.example/gant",
      backendOrigin: "http://127.0.0.1:4000",
      projectIds: ["codex-qa-project-1"],
      username: "qa-owner",
      password: "qa-password",
      fetchImpl,
    });

    expect(result.deleted).toEqual(["codex-qa-project-1"]);
    expect(fetchImpl).toHaveBeenCalledTimes(4);
    expect(fetchImpl).toHaveBeenCalledWith(
      "http://127.0.0.1:4000/api/auth/login",
      expect.objectContaining({ method: "POST" }),
    );
    expect(fetchImpl).toHaveBeenCalledWith(
      "http://127.0.0.1:4000/api/projects/codex-qa-project-1",
      expect.objectContaining({ method: "DELETE" }),
    );
  });

  it("stops auth fallback after rejected credentials", async () => {
    const fetchImpl = vi.fn(async () =>
      new Response(JSON.stringify({ error: "invalid_credentials" }), {
        status: 401,
        headers: { "Retry-After": "900" },
      }));

    await expect(cleanupQaProjectsViaApi({
      baseUrl: "https://vibe.bbooster.io/gant",
      backendOrigin: "http://127.0.0.1:4000",
      projectIds: ["codex-qa-project-1"],
      username: "qa-owner",
      password: "wrong-password",
      fetchImpl,
    })).rejects.toThrow(/HTTP 401.*Retry-After: 900/);
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });

  it("treats an empty project registry as an empty explicit scope", async () => {
    const fetchImpl = vi.fn();
    const result = await cleanupQaProjectsViaApi({
      baseUrl: "https://vibe.bbooster.io/gant",
      projectIdFile: "/tmp/non-existent-codex-qa-registry.txt",
      fetchImpl,
    });

    expect(result.candidates).toEqual([]);
    expect(result.deleted).toEqual([]);
    expect(fetchImpl).not.toHaveBeenCalled();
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

  it("treats backend 400 project-not-found as already cleaned", async () => {
    const fetchImpl = vi.fn(async (input: string, init?: RequestInit) => {
      const method = init?.method ?? "GET";
      if (method === "GET" && input === "https://vibe.bbooster.io/api/projects") {
        return new Response(
          JSON.stringify({
            items: [{ id: "project-1", name: "Codex QA project 123" }],
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      if (method === "DELETE" && input === "https://vibe.bbooster.io/api/projects/project-1") {
        return new Response(JSON.stringify({ error: "Project not found." }), {
          status: 400,
          headers: { "Content-Type": "application/json" },
        });
      }
      return new Response("not-found", { status: 404 });
    });

    const result = await cleanupQaProjectsViaApi({
      baseUrl: "https://vibe.bbooster.io/gant",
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

  it("deletes only explicitly listed managed QA project ids", async () => {
    const fetchImpl = vi.fn(async (input: string, init?: RequestInit) => {
      const method = init?.method ?? "GET";
      if (method === "DELETE" && input === "https://vibe.bbooster.io/api/projects/codex-qa-project-1") {
        return new Response(JSON.stringify({ success: true }), { status: 200 });
      }
      if (method === "DELETE" && input === "https://vibe.bbooster.io/api/projects/codex-qa-project-2") {
        return new Response(JSON.stringify({ success: true }), { status: 200 });
      }
      return new Response("not-found", { status: 404 });
    });

    const result = await cleanupQaProjectsViaApi({
      baseUrl: "https://vibe.bbooster.io/gant",
      projectIds: ["codex-qa-project-1", "codex-qa-project-2"],
      fetchImpl,
    });

    expect(result.listUrl).toBeNull();
    expect(result.deleted).toEqual(["codex-qa-project-1", "codex-qa-project-2"]);
    expect(fetchImpl).toHaveBeenCalledTimes(2);
  });

  it("refuses to delete direct project ids outside managed QA namespace", async () => {
    await expect(
      cleanupQaProjectsViaApi({
        baseUrl: "https://vibe.bbooster.io/gant",
        projectIds: ["customer-project-1"],
        fetchImpl: vi.fn(),
      }),
    ).rejects.toThrow(/Refusing to delete non-managed project ids/);
  });
});
