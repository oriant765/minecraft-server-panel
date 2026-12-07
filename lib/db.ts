import "server-only";
import { neon } from "@neondatabase/serverless";

function getSql() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is not configured");
  return neon(url);
}

export async function getServerConfig() {
  const sql = getSql();
  const rows = await sql`SELECT id, hostname, exaroton_server_id, display_name
    FROM minecraft_panel.server_config WHERE id = 1 LIMIT 1`;
  if (!rows[0]) throw new Error("Minecraft server configuration row is missing");
  return rows[0] as { id: number; hostname: string; exaroton_server_id: string | null; display_name: string };
}

export async function saveResolvedServerId(id: string) {
  const sql = getSql();
  await sql`UPDATE minecraft_panel.server_config SET exaroton_server_id = ${id}, updated_at = now() WHERE id = 1`;
}

export async function createOperation(id: string, type: string, details: Record<string, unknown> = {}) {
  const sql = getSql();
  await sql`INSERT INTO minecraft_panel.operation_history
    (id, operation_type, status, details, started_at)
    VALUES (${id}, ${type}, 'running', ${JSON.stringify(details)}::jsonb, now())`;
}

export async function finishOperation(id: string, status: "succeeded" | "failed", error?: string) {
  const sql = getSql();
  await sql`UPDATE minecraft_panel.operation_history
    SET status = ${status}, error_message = ${error ?? null}, completed_at = now()
    WHERE id = ${id}`;
}

export async function recordBackup(id: string, backupId: string | null, type: "create" | "restore", status: "running" | "succeeded" | "failed", error?: string) {
  const sql = getSql();
  await sql`INSERT INTO minecraft_panel.backup_operations
    (id, exaroton_backup_id, operation_type, status, error_message, completed_at)
    VALUES (${id}, ${backupId}, ${type}, ${status}, ${error ?? null}, CASE WHEN ${status} = 'running' THEN NULL ELSE now() END)
    ON CONFLICT (id) DO UPDATE SET
      exaroton_backup_id = EXCLUDED.exaroton_backup_id,
      status = EXCLUDED.status,
      error_message = EXCLUDED.error_message,
      completed_at = EXCLUDED.completed_at`;
}
