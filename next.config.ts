import type { NextConfig } from "next";
import { execFileSync } from "node:child_process";
import path from "path";

const basePath = "/gant";
const qaDistDir = process.env.NEXT_QA_DIST_DIR?.trim();
const isProductionBuild = process.env.NODE_ENV === "production";
const isQaProductionRuntime = process.env.QA_E2E_FRONTEND_MODE === "production";
const gitHeadBuildIdPattern = /^[0-9a-f]{40}$/;

// In a git worktree (.claude/worktrees/<name>), node_modules live 3 levels up
// in the main repo. Expand turbopack root so it can resolve packages there.
const repoRoot = path.resolve(__dirname, "../../..");
const isWorktree = __dirname.includes("/.claude/worktrees/");

export type GitHeadBuildIdRunner = (cwd: string) => string;

const readGitHeadBuildId: GitHeadBuildIdRunner = (cwd) =>
  execFileSync("git", ["rev-parse", "--verify", "HEAD^{commit}"], {
    cwd,
    encoding: "utf8",
    timeout: 5_000,
  }).trim();

export const resolveGitHeadBuildId = (
  runGitHead: GitHeadBuildIdRunner = readGitHeadBuildId,
): string => {
  let rawBuildId: string;

  try {
    rawBuildId = runGitHead(__dirname);
  } catch (error) {
    const message =
      error instanceof Error ? error.message : String(error);
    throw new Error(`Failed to read git HEAD for Next build ID: ${message}`);
  }

  const buildId = rawBuildId.trim().toLowerCase();

  if (!gitHeadBuildIdPattern.test(buildId)) {
    throw new Error(
      `Expected full 40-character lowercase git SHA for Next build ID, got "${buildId}"`,
    );
  }

  return buildId;
};

export const createNextConfig = (
  options: { runGitHead?: GitHeadBuildIdRunner } = {},
): NextConfig => ({
  /* config options here */
  // Project-owned instructions must not be rewritten by the development server.
  agentRules: false,
  reactCompiler: isProductionBuild,
  output: isQaProductionRuntime ? undefined : "export",
  allowedDevOrigins: ["127.0.0.1"],
  distDir: qaDistDir && qaDistDir.length > 0 ? qaDistDir : ".next",
  turbopack: {
    // Fix incorrect workspace root inference in some environments.
    root: isWorktree ? repoRoot : __dirname,
  },
  // App is served under https://vibe.bbooster.io/gant
  basePath,
  trailingSlash: true,
  env: {
    NEXT_PUBLIC_BASE_PATH: basePath,
    NEXT_PUBLIC_RELEASE_SHA: resolveGitHeadBuildId(options.runGitHead),
  },
  images: {
    // Required for static export when using `next/image`
    unoptimized: true,
  },
  async generateBuildId() {
    return resolveGitHeadBuildId(options.runGitHead);
  },
  async rewrites() {
    if (process.env.NODE_ENV !== "development" && !isQaProductionRuntime) {
      return [];
    }

    return [
      {
        source: "/p/:path*",
        destination: "/",
      },
      {
        source: "/workload/",
        destination: "/",
      },
    ];
  },
});

export default createNextConfig();
