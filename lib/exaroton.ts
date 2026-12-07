import "server-only";
import { getServerConfig, saveResolvedServerId } from "./db";

const API = "https://api.exaroton.com/v1";

type Envelope<T> = { success: boolean; error: string | null; data: T | null };
export type ExarotonServer = {
  id: string; name: string; address: string; motd?: string; status: number;
  players?: { max: number; count: number; list?: string[] };
  software?: { name: string; version: string } | null;
};
export type Backup = {
  id: string; name: string; type: string; status: string; created: number | null;
  size: number | null; backupAccount?: string | null;
};

async function api<T>(path: string, init: RequestInit = {}): Promise<T> {
  const token = process.env.EXAROTON_API_TOKEN;
  if (!token) throw new Error("EXAROTON_API_TOKEN is not configured");
  const response = await fetch(API + path, {
    ...init,
    cache: "no-store",
    headers: {
      Authorization: `Bearer ${token}`,
      ...(init.body ? { "Content-Type": "application/json" } : {}),
      ...init.headers
    }
  });
  const body = await response.json() as Envelope<T>;
  if (!response.ok || !body.success) throw new Error(body.error || `Exaroton API error (${response.status})`);
  if (body.data === null) return null as T;
  return body.data;
}

export async function getConfiguredServerId() {
  const config = await getServerConfig();
  const explicit = process.env.EXAROTON_SERVER_ID || config.exaroton_server_id;
  if (explicit) {
    const server = await api<ExarotonServer>(`/servers/${encodeURIComponent(explicit)}/`);
    if (server.address.toLowerCase() !== config.hostname.toLowerCase()) {
      throw new Error("Configured Exaroton server ID does not match the saved hostname");
    }
    return { id: explicit, server };
  }
  const servers = await api<ExarotonServer[]>("/servers/");
  const matches = (servers ?? []).filter((s) => s.address.toLowerCase() === config.hostname.toLowerCase());
  if (matches.length !== 1) throw new Error(`Expected exactly one Exaroton server matching ${config.hostname}; found ${matches.length}`);
  await saveResolvedServerId(matches[0].id);
  return { id: matches[0].id, server: matches[0] };
}

export async function serverAction(action: "start" | "stop") {
  const { id } = await getConfiguredServerId();
  return api<string>(`/servers/${id}/${action}/`, { method: "GET" });
}

export async function getServerLogs() {
  const { id } = await getConfiguredServerId();
  return api<{ content: string | null }>(`/servers/${id}/logs/`);
}

export async function sendServerCommand(command: string) {
  const { id } = await getConfiguredServerId();
  return api<string>(`/servers/${id}/command/`, {
    method: "POST",
    body: JSON.stringify({ command })
  });
}

export async function listBackups() {
  const { id } = await getConfiguredServerId();
  return api<{ page: number; lastPage: number; total: number; items: Backup[]; running: boolean }>(
    `/servers/${id}/backups/?page=1`
  );
}

export async function createBackup() {
  const { id } = await getConfiguredServerId();
  return api<Backup>(`/servers/${id}/backups/`, { method: "POST", body: JSON.stringify({}) });
}

export async function restoreBackup(backupId: string) {
  const { id, server } = await getConfiguredServerId();
  if (![0, 7].includes(server.status)) throw new Error("Server must be offline or crashed before restoring a backup");
  const backups = await listBackups();
  const backup = backups.items.find((item) => item.id === backupId);
  if (!backup || backup.status !== "created") throw new Error("Backup was not found or is not ready to restore");
  if (backups.running) throw new Error("Another backup operation is already running");
  return api<Backup>(`/servers/${id}/backups/${encodeURIComponent(backupId)}/restore/`, {
    method: "POST",
    body: JSON.stringify({})
  });
}
