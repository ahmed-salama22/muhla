import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  reactStrictMode: true,
  // The dev-tools badge sits on top of the nav's user block and spoils the side-by-side screenshots (08-DESIGN).
  devIndicators: false,
  // Native canvas for rendering PDF pages to images for OCR (T6); loaded from node_modules, not bundled.
  serverExternalPackages: ["@napi-rs/canvas"],
};

export default nextConfig;
