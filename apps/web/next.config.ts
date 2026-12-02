import type { NextConfig } from "next";
import path from "node:path";
import { config } from "dotenv";

// One settings file for the whole project: referorg-mono/.env
config({ path: "../../.env" });

const nextConfig: NextConfig = {
  transpilePackages: ["@referorg/db", "@referorg/ai"],
  outputFileTracingRoot: path.join(__dirname, "../../"), // the project root (silences the lockfile warning)
};

export default nextConfig;
