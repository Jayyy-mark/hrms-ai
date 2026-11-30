import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Vercel uses its native serverless build output; standalone is kept for local/container deployments.
  output: process.env.VERCEL ? undefined : "standalone",
  reactStrictMode: true,
  poweredByHeader: false,
  typescript: {
    // Strict by default; Docker builds run `bun x tsc --noEmit` explicitly beforehand
    // and set SKIP_NEXT_TYPECHECK=1 to avoid Next.js 16 + Bun Alpine worker hangs.
    ignoreBuildErrors: process.env.SKIP_NEXT_TYPECHECK === "1",
  },
};

export default nextConfig;
