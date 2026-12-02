import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import * as schema from "./schema";

export * from "./schema";
export { schema };

/**
 * One shared connection pool per process.
 * On Vercel the site runs as many small copies, so each keeps only a few connections (DB_POOL_MAX, default 3)
 * and should use Supabase's Transaction pooler (port 6543), which doesn't support prepared statements.
 */
export function createDb(url = process.env.DATABASE_URL) {
  if (!url) throw new Error("DATABASE_URL is not set");
  const serverless = Boolean(process.env.VERCEL);
  const transactionPooler = /:6543(\/|$)/.test(url);
  const client = postgres(url, {
    max: Number(process.env.DB_POOL_MAX ?? (serverless ? 3 : 10)),
    prepare: !transactionPooler,
    idle_timeout: serverless ? 20 : undefined, // close idle connections so sleeping copies don't hold them
    connect_timeout: 15,
  });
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
