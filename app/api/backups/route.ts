import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { assertSameOrigin, requireAuth } from "@/lib/auth";
import { createOperation, finishOperation, recordBackup } from "@/lib/db";
import { createBackup, listBackups } from "@/lib/exaroton";
export const dynamic = "force-dynamic";
export async function GET() {
  try { await requireAuth(); return NextResponse.json(await listBackups()); }
  catch (error) { const message = error instanceof Error ? error.message : "Backup request failed"; return NextResponse.json({ error: message }, { status: message === "UNAUTHORIZED" ? 401 : 502 }); }
}
export async function POST() {
  let id: string | null = null;
  try {
    await requireAuth(); await assertSameOrigin();
    id = randomUUID(); await createOperation(id, "backup_create", {}); await recordBackup(id, null, "create", "running");
    try {
      const backup = await createBackup();
      await finishOperation(id, "succeeded"); await recordBackup(randomUUID(), backup.id, "create", "succeeded");
      return NextResponse.json({ ok: true, backup });
    } catch (error) {
      const reason = error instanceof Error ? error.message : "Backup failed";
      await finishOperation(id, "failed", reason); await recordBackup(randomUUID(), null, "create", "failed", reason); throw error;
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : "Backup creation failed";
    return NextResponse.json({ error: message }, { status: message === "UNAUTHORIZED" ? 401 : 502 });
  }
}
