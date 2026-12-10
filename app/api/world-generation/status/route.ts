import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const MAIN_SERVER_ID = "BvzZkSKb6FX3lEBZ";

export async function GET() {
  try {
    const base = process.env.EXAROTON_MAIN_WORKER_URL;
    const key = process.env.EXAROTON_MAIN_WORKER_KEY;
    if (!base || !key) return NextResponse.json({ state: "not_configured", detail: "Основной Worker ещё не подключён" });
    const response = await fetch(new URL("/status", base), {
      headers: { Authorization: `Bearer ${key}` },
      cache: "no-store",
      signal: AbortSignal.timeout(10000)
    });
    const data = await response.json().catch(() => ({}));
    if (data.serverId !== MAIN_SERVER_ID) return NextResponse.json({ state: "error", detail: "Worker вернул неожиданный ID сервера; операция заблокирована" }, { status: 503 });
    return NextResponse.json(data, { status: response.status });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Worker status unavailable";
    return NextResponse.json({ state: "error", detail: message }, { status: 502 });
  }
}
