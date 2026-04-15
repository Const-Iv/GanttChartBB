import { describe, expect, it } from "vitest";

import {
  assertQaWorkspaceSafety,
  createQaProjectId,
  createQaProjectName,
  isLocalQaBaseUrl,
  isQaProjectId,
  isQaProjectName,
} from "./qa-project-policy.mjs";

describe("qa-project-policy", () => {
  it("detects local QA base urls", () => {
    expect(isLocalQaBaseUrl("http://127.0.0.1:3000/gant")).toBe(true);
    expect(isLocalQaBaseUrl("https://vibe.bbooster.io/gant")).toBe(false);
  });

  it("blocks local workspace creation without isolated db", () => {
    expect(() =>
      assertQaWorkspaceSafety({
        baseUrl: "http://127.0.0.1:3000/gant",
        qaDbPath: null,
      }),
    ).toThrow(/isolated DB/);
  });

  it("allows remote QA base without isolated db", () => {
    expect(() =>
      assertQaWorkspaceSafety({
        baseUrl: "https://vibe.bbooster.io/gant",
        qaDbPath: null,
      }),
    ).not.toThrow();
  });

  it("creates current QA project names and recognizes them", () => {
    const name = createQaProjectName({
      label: "project",
      now: 1773573573000,
      random: () => 0.12345,
    });
    expect(name).toMatch(/^Codex QA project 1773573573000-/);
    expect(isQaProjectName(name)).toBe(true);
    expect(isQaProjectName("QA project legacy")).toBe(false);
    expect(isQaProjectName("QA project legacy", { includeLegacy: true })).toBe(true);
  });

  it("creates managed QA project ids and recognizes them", () => {
    const projectId = createQaProjectId({
      now: 1773573573000,
      random: () => 0.12345,
    });

    expect(projectId).toMatch(/^codex-qa-project-1773573573000-/);
    expect(isQaProjectId(projectId)).toBe(true);
    expect(isQaProjectId("project-1773573573000-abc123")).toBe(false);
  });
});
