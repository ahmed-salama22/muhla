import { existsSync } from "node:fs";

// Load .env.local into process.env for CLI scripts (Next.js does this for the app). Values are never printed.
export function loadEnv(): void {
  for (const file of [".env.local", ".env"]) {
    if (existsSync(file)) process.loadEnvFile(file);
  }
  if (!process.env.DATABASE_URL) {
    console.error("DATABASE_URL is not set. Add it to .env.local (see .env.example).");
    process.exit(1);
  }
}

/** Host and port only, for log lines; never the credentials. */
export function dbLabel(): string {
  try {
    const u = new URL(process.env.DATABASE_URL ?? "");
    return `${u.hostname}:${u.port}`;
  } catch {
    return "(unparseable DATABASE_URL)";
  }
}
