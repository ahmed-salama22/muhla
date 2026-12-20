import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// CLAUDE.md fixes the command names; later tasks rely on them existing.
const REQUIRED_SCRIPTS = [
  "dev",
  "build",
  "typecheck",
  "lint",
  "test",
  "e2e",
  "db:migrate",
  "db:seed",
  "db:reset",
  "samples",
  "eval",
];

describe("package.json scripts", () => {
  const pkg = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8")) as {
    scripts: Record<string, string>;
  };

  it.each(REQUIRED_SCRIPTS)("defines npm run %s", (name) => {
    expect(pkg.scripts[name]).toBeTruthy();
  });
});
