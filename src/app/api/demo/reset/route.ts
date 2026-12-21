// POST /api/demo/reset {mode: 'sample'|'empty'} — re-seeds the demo org (04-API, 07 §Golden seed).
import { guard } from "@/lib/api-route";
// Reads the sample files from Storage (uploaded by `npm run db:seed`), so it works on Vercel too.
import { NextResponse } from "next/server";
import { z } from "zod";
import { apiError } from "@/lib/api-error";
import { getToday } from "@/lib/dates/today";
import { getDb } from "@/lib/db/client";
import { buildSeedPlan } from "@/lib/seed/build";
import { writeSeed, type AnyDb } from "@/lib/seed/run";
import { getSession } from "@/lib/session";
import { getFile } from "@/lib/storage";

export const maxDuration = 60;

const Body = z.object({ mode: z.enum(["sample", "empty"]) });

async function handlePOST(req: Request) {
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return apiError(
      "invalid_input",
      "mode must be 'sample' or 'empty'",
      z.flattenError(parsed.error).fieldErrors,
    );
  }
  const { org } = await getSession();
  try {
    const plan = await buildSeedPlan({
      orgSlug: org.slug,
      mode: parsed.data.mode,
      today: getToday(),
      readFile: (f) => getFile(f.key),
      readBoxes: (f) => getFile(f.key).catch(() => null),
    });
    await writeSeed(getDb() as unknown as AnyDb, plan);
    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("demo reset failed", err);
    return apiError(
      "internal",
      "Reset failed. Run `npm run db:seed` once to upload the sample files.",
    );
  }
}

export const POST = guard(handlePOST);
