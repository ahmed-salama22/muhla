import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  reactStrictMode: true,
  // The dev-tools badge sits on top of the nav's user block and spoils the side-by-side screenshots (08-DESIGN).
  devIndicators: false,
};

export default nextConfig;
