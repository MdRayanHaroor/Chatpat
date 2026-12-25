import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // which deployment this is, see components/admin/app-install.tsx
  env: { NEXT_PUBLIC_BUILD: process.env.VERCEL_GIT_COMMIT_SHA ?? process.env.BUILD_ID ?? "" },
  turbopack: {
    rules: {
      "*.css": { loaders: ["@tailwindcss/turbopack"], as: "*.css" },
    },
  },
};

export default nextConfig;
