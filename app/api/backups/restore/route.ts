import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { assertSameOrigin, requireAuth } from "@/lib/auth";
import { createOperation, finishOperation, recordBackup } from "@/lib/db";
import { restoreBackup } from "@/lib/exaroton";
export async function POST(request: Request) {
  try {
    await requireAuth(); await assertSameOrigin();
    const body = await request.json() as { backupId?: string };
    if (typeof body.backupId !== "string" || !/^[A-Za-z0-9_-]{4,80}$/.test(body.backupId)) return NextResponse.json({ error: "Invalid backup ID" }, { status: 400 });
    const id = randomUUID(); await createOperation(id, "backup_restore", { backupId: body.backupId }); await recordBackup(id, body.backupId, "restore", "running");
    try {
      const backup = await restoreBackup(body.backupId);
      await finishOperation(id, "succeeded"); await recordBackup(randomUUID(), body.backupId, "restore", "succeeded");
      return NextResponse.json({ ok: true, backup, message: "Restore started. Do not start the server until Exaroton reports that the operation has finished." });
    } catch (error) {
      const reason = error instanceof Error ? error.message : "Restore failed";
      await finishOperation(id, "failed", reason); await recordBackup(randomUUID(), body.backupId, "restore", "failed", reason); throw error;
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : "Restore failed";
    return NextResponse.json({ error: message }, { status: message === "UNAUTHORIZED" ? 401 : 502 });
  }
}
