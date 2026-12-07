import { NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth";
import { getConfiguredServerId } from "@/lib/exaroton";
export const dynamic = "force-dynamic";
export async function GET() {
  try { await requireAuth(); const { server } = await getConfiguredServerId(); return NextResponse.json({ server }); }
  catch (error) { const message = error instanceof Error ? error.message : "Server request failed"; return NextResponse.json({ error: message }, { status: message === "UNAUTHORIZED" ? 401 : 502 }); }
}
