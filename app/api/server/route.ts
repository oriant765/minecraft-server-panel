import { NextResponse } from "next/server";
import { getConfiguredServerId } from "@/lib/exaroton";
export const dynamic = "force-dynamic";
export async function GET() {
  try { const { server } = await getConfiguredServerId(); return NextResponse.json({ server }); }
  catch (error) { const message = error instanceof Error ? error.message : "Server request failed"; return NextResponse.json({ error: message }, { status: 502 }); }
}
