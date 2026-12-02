import type { NextConfig } from "next";
import path from "node:path";
import { config } from "dotenv";

// One settings file for the whole project: referorg-mono/.env
config({ path: "../../.env" });

/** Security headers on every page. (Razorpay Checkout opens in its own frame, which these allow.) */
const securityHeaders = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },                       // nobody can put ReferOrg inside their site (clickjacking)
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=(self \"https://api.razorpay.com\")" },
  { key: "Content-Security-Policy", value: "frame-ancestors 'none'; base-uri 'self'; object-src 'none'" },
  ...(process.env.NODE_ENV === "production"
    ? [{ key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains; preload" }] // always HTTPS
    : []),
];

const nextConfig: NextConfig = {
  transpilePackages: ["@referorg/db", "@referorg/ai"],
  outputFileTracingRoot: path.join(__dirname, "../../"), // the project root (silences the lockfile warning)
  poweredByHeader: false,
  async headers() {
    return [{ source: "/:path*", headers: securityHeaders }];
  },
};

export default nextConfig;
