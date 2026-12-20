import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import * as schema from "./schema";

// DATABASE_URL is Supabase's transaction pooler (port 6543), which does not support prepared statements:
// the client must use prepare: false (CLAUDE.md).
function connect() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is not set. Add it to .env.local (see .env.example).");
  const client = postgres(url, { prepare: false, max: 5 });
  return drizzle(client, { schema, casing: undefined });
}

type Db = ReturnType<typeof connect>;

// One client per server process (and per dev hot reload).
const globalForDb = globalThis as unknown as { mohlaDb?: Db };

export function getDb(): Db {
  globalForDb.mohlaDb ??= connect();
  return globalForDb.mohlaDb;
}

export { schema };
