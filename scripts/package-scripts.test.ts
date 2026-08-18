import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

type PackageJson = {
  scripts?: Record<string, string>;
};

const readPackageScripts = () => {
  const packageJson = JSON.parse(
    readFileSync(path.resolve(process.cwd(), "package.json"), "utf8"),
  ) as PackageJson;
  return packageJson.scripts ?? {};
};

describe("package QA scripts", () => {
  it("keeps critical performance runner compatible with current Vitest CLI", () => {
    const scripts = readPackageScripts();
    const perfScript = scripts["qa:perf:critical"];

    expect(perfScript).toBeDefined();
    expect(perfScript).not.toContain("--poolOptions");
    expect(perfScript).toContain("src/lib/perf/savedState.performance.test.ts");
    expect(perfScript).toContain("backend/tests/contracts/saved-state-performance.test.mjs");
    expect(perfScript).toContain("--maxWorkers=1");
    expect(perfScript).toContain("--no-file-parallelism");
  });

  it("wires qa:agent through backend-aware dependency preflight", () => {
    const source = readFileSync(
      path.resolve(process.cwd(), "scripts", "deterministic-feedback-loop.mjs"),
      "utf8",
    );

    expect(source).toContain("ensureTaskWorktreeDependencies");
    expect(source).toContain("describeTaskWorktreeDependencyFailure");
  });

  it("exposes artifact-only production database inspection and compaction commands", () => {
    const scripts = readPackageScripts();

    expect(scripts["db:prod:space"]).toBe("node scripts/db-prod-agent.mjs space");
    expect(scripts["db:prod:compact"]).toBe("node scripts/db-prod-agent.mjs compact");
  });

  it("exposes the canonical prepare, rollback, retention, and hold release commands", () => {
    const scripts = readPackageScripts();

    expect(scripts["deploy:prepare"]).toBe("node scripts/deploy-agent.mjs --prepare-only");
    expect(scripts["deploy:status"]).toBe("node scripts/release-agent.mjs status");
    expect(scripts["deploy:bootstrap"]).toBe("node scripts/release-agent.mjs bootstrap");
    expect(scripts["deploy:rollback"]).toBe("node scripts/release-agent.mjs rollback");
    expect(scripts["deploy:retention"]).toBe("node scripts/release-agent.mjs retention");
    expect(scripts["deploy:hold"]).toBe("node scripts/release-agent.mjs hold");
  });
});
