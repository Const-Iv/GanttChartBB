import type { NextConfig } from "next";

const basePath = "/gant";

const nextConfig: NextConfig = {
  /* config options here */
  reactCompiler: true,
  output: "export",
  turbopack: {
    // Fix incorrect workspace root inference in some environments.
    root: __dirname,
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
    if (process.env.NODE_ENV !== "development") {
      return [];
    }

    return [
      {
        source: "/p/:path*",
        destination: "/",
      },
    ];
  },
};

export default nextConfig;
