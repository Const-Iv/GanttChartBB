import type { NextConfig } from "next";
import path from "path";

const basePath = "/gant";
const qaDistDir = process.env.NEXT_QA_DIST_DIR?.trim();
const isProductionBuild = process.env.NODE_ENV === "production";
const isQaProductionRuntime = process.env.QA_E2E_FRONTEND_MODE === "production";

// In a git worktree (.claude/worktrees/<name>), node_modules live 3 levels up
// in the main repo. Expand turbopack root so it can resolve packages there.
const repoRoot = path.resolve(__dirname, "../../..");
const isWorktree = __dirname.includes("/.claude/worktrees/");

const nextConfig: NextConfig = {
  /* config options here */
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
  },
  images: {
    // Required for static export when using `next/image`
    unoptimized: true,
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
};

export default nextConfig;
