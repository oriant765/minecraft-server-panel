import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { assertSameOrigin, requireAuth } from "@/lib/auth";
import { createOperation, finishOperation } from "@/lib/db";
import { serverAction } from "@/lib/exaroton";
export async function POST(request: Request) {
  let operationId: string | null = null;
  try {
    await requireAuth(); await assertSameOrigin();
    const body = await request.json() as { action?: string };
    if (body.action !== "start" && body.action !== "stop") return NextResponse.json({ error: "Invalid action" }, { status: 400 });
    operationId = randomUUID();
    await createOperation(operationId, body.action, {});
    try { await serverAction(body.action); await finishOperation(operationId, "succeeded"); }
    catch (error) { await finishOperation(operationId, "failed", error instanceof Error ? error.message : "Unknown error"); throw error; }
    return NextResponse.json({ ok: true });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Action failed";
    return NextResponse.json({ error: message }, { status: message === "UNAUTHORIZED" ? 401 : 502 });
  }
}
