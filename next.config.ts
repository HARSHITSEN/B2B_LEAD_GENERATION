import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Every page in this app is authenticated and per-user, so Cache Components' prerendered shells
  // add constraints without benefit. Data is always read fresh from the database.
  cacheComponents: false,
  // Native/Node-only packages used by the worker and data layer.
  serverExternalPackages: ["pg", "bullmq", "ioredis", "exceljs", "@prisma/adapter-pg"],
  poweredByHeader: false,
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
        ],
      },
    ];
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
