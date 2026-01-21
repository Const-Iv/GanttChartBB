import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  reactCompiler: true,
  output: "export",
  // App is served under https://vibe.bbooster.io/gant
  basePath: "/gant",
  trailingSlash: true,
  images: {
    // Required for static export when using `next/image`
    unoptimized: true,
  },
};

export default nextConfig;
