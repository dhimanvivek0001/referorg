import { createDb, type Db } from "@referorg/db";

// Reuse one connection pool across hot reloads in development.
const g = globalThis as unknown as { __referorgDb?: Db };

export function getDb(): Db {
  if (!g.__referorgDb) g.__referorgDb = createDb();
  return g.__referorgDb;
}
