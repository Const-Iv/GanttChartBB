import path from "node:path";
import { execFileSync } from "node:child_process";
import { describe, expect, it } from "vitest";

import {
  BROWSER_ORACLE_ARTIFACT_ROOT,
  buildBrowserOracleArtifactPath,
  resolveBrowserOracleRunKey,
} from "../tests/e2e/artifact-paths";

const resolveAbsoluteArtifactPath = (artifactPath: string) => path.resolve(artifactPath);

describe("browser oracle artifact paths", () => {
  it("keeps a valid QA_E2E_DIST_KEY as the run folder", () => {
    const env = { QA_E2E_DIST_KEY: "smoke-1785508649620-56671", QA_E2E_MODE: "qa" };
    const artifactPath = buildBrowserOracleArtifactPath("scenario-narrow.png", env, 4515);

    expect(resolveBrowserOracleRunKey(env, 4515)).toBe("smoke-1785508649620-56671");
    expect(artifactPath).toBe(
      path.join(
        BROWSER_ORACLE_ARTIFACT_ROOT,
        "smoke-1785508649620-56671",
        "unified-adaptive-optimizer",
        "scenario-narrow.png",
      ),
    );
  });

  it("strips traversal and separators from unsafe run keys", () => {
    const env = { QA_E2E_DIST_KEY: "../QA/../escape//run key", QA_E2E_MODE: "qa" };
    const runKey = resolveBrowserOracleRunKey(env, 4515);
    const artifactPath = buildBrowserOracleArtifactPath("../scenario-desktop.png", env, 4515);
    const absolutePath = resolveAbsoluteArtifactPath(artifactPath);
    const absoluteRoot = resolveAbsoluteArtifactPath(BROWSER_ORACLE_ARTIFACT_ROOT);

    expect(runKey).toBe("run-key");
    expect(runKey).not.toContain("..");
    expect(runKey).not.toContain("/");
    expect(runKey).not.toContain("\\");
    expect(absolutePath.startsWith(`${absoluteRoot}${path.sep}`)).toBe(true);
    expect(artifactPath).toBe(
      path.join(BROWSER_ORACLE_ARTIFACT_ROOT, "run-key", "unified-adaptive-optimizer", "scenario-desktop.png"),
    );
  });

  it("falls back to a safe file name when the requested name is empty", () => {
    const env = { QA_E2E_DIST_KEY: "smoke-1785508649620-56671", QA_E2E_MODE: "qa" };
    const artifactPath = buildBrowserOracleArtifactPath("   ", env, 4515);

    expect(artifactPath).toBe(
      path.join(BROWSER_ORACLE_ARTIFACT_ROOT, "smoke-1785508649620-56671", "unified-adaptive-optimizer", "artifact.png"),
    );
  });

  it("uses mode plus pid when QA_E2E_DIST_KEY is missing", () => {
    const env = { QA_E2E_MODE: "smoke" };

    expect(resolveBrowserOracleRunKey(env, 4515)).toBe("smoke-4515");
    expect(buildBrowserOracleArtifactPath("period-narrow.png", env, 4515)).toBe(
      path.join(BROWSER_ORACLE_ARTIFACT_ROOT, "smoke-4515", "unified-adaptive-optimizer", "period-narrow.png"),
    );
  });

  it("keeps generated artifact paths ignored by Git", () => {
    const artifactPath = buildBrowserOracleArtifactPath(
      "scenario-narrow.png",
      { QA_E2E_DIST_KEY: "smoke-ignore-guard" },
      4515,
    );

    expect(() =>
      execFileSync("git", ["check-ignore", "--quiet", artifactPath], {
        cwd: process.cwd(),
        stdio: "ignore",
      }),
    ).not.toThrow();
  });
});
