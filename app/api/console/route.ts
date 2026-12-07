import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { assertSameOrigin, requireAuth } from "@/lib/auth";
import { createOperation, finishOperation } from "@/lib/db";
import { getServerLogs, sendServerCommand } from "@/lib/exaroton";
export const dynamic = "force-dynamic";
export async function GET() {
  try { await requireAuth(); const logs = await getServerLogs(); return NextResponse.json({ content: logs?.content ?? "" }); }
  catch (error) { const message = error instanceof Error ? error.message : "Console request failed"; return NextResponse.json({ error: message }, { status: message === "UNAUTHORIZED" ? 401 : 502 }); }
}
export async function POST(request: Request) {
  try {
    await requireAuth(); await assertSameOrigin();
    const body = await request.json() as { command?: string };
    if (typeof body.command !== "string" || !body.command.trim() || body.command.length > 256) return NextResponse.json({ error: "Команда должна содержать от 1 до 256 символов" }, { status: 400 });
    const id = randomUUID(); await createOperation(id, "console_command", { command: body.command.trim() });
    try { await sendServerCommand(body.command.trim()); await finishOperation(id, "succeeded"); }
    catch (error) { await finishOperation(id, "failed", error instanceof Error ? error.message : "Command failed"); throw error; }
    return NextResponse.json({ ok: true });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Command failed";
    return NextResponse.json({ error: message }, { status: message === "UNAUTHORIZED" ? 401 : 502 });
  }
}
