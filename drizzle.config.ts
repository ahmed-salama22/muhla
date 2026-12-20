import { defineConfig } from "drizzle-kit";

// Migrations are generated from src/lib/db/schema.ts into drizzle/ (`npx drizzle-kit generate`).
// The views are a hand-written SQL migration (drizzle/0001_views.sql), created with `drizzle-kit generate --custom`.
// Applying them is `npm run db:migrate` (scripts/migrate.ts), which reads DATABASE_URL from .env.local.
export default defineConfig({
  dialect: "postgresql",
  schema: "./src/lib/db/schema.ts",
  out: "./drizzle",
  dbCredentials: { url: process.env.DATABASE_URL ?? "" },
});
