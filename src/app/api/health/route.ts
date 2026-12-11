import { NextResponse } from "next/server";

import { db } from "~/server/db";

export const dynamic = "force-dynamic";

/** Liveness + database check, used as the Railway healthcheck. */
export async function GET() {
  try {
    await db.$queryRaw`SELECT 1`;
    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json({ ok: false, error: "database unreachable" }, { status: 503 });
  }
}
