import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import * as schema from "./schema";

export * from "./schema";
export { schema };

/** One shared connection pool per process. In serverless, keep `max` small and use a pooler (Supabase/PgBouncer). */
export function createDb(url = process.env.DATABASE_URL) {
  if (!url) throw new Error("DATABASE_URL is not set");
  const client = postgres(url, { max: Number(process.env.DB_POOL_MAX ?? 10) });
  return drizzle(client, { schema });
}

export type Db = ReturnType<typeof createDb>;
export * from "./services";
export * from "./feeds";
export * from "./verify";
export * from "./razorpay";
export * from "./payments";
export * from "./employer";
export * from "./account";
