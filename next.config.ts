import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Guides and screenshots are read from disk at request time, so a traced
  // (serverless or standalone) build has to carry the data directory with it.
  outputFileTracingIncludes: {
    "/**": ["./data/**/*"],
  },
};

export default nextConfig;
