import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  experimental: {
    // Uploads are capped at 10 MB. Allow room for multipart boundaries and fields.
    serverActions: { bodySizeLimit: "11mb" },
  },
  // Both extraction libraries use Node.js APIs that the server bundle should load directly.
  serverExternalPackages: ["mammoth", "unpdf"],
};

export default nextConfig;
