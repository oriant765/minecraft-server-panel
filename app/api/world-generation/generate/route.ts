import { NextResponse } from "next/server";
import { assertSameOrigin } from "@/lib/auth";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const MAIN_SERVER_ID = "BvzZkSKb6FX3lEBZ";

export async function POST() {
  try {
    await assertSameOrigin();
    const base = process.env.EXAROTON_MAIN_WORKER_URL;
    const key = process.env.EXAROTON_MAIN_WORKER_KEY;
    if (!base || !key) return NextResponse.json({ error: "Основной Worker ещё не подключён. Настройте его URL и ключ в Vercel." }, { status: 503 });

    const statusResponse = await fetch(new URL("/status", base), {
      headers: { Authorization: `Bearer ${key}` },
      cache: "no-store",
      signal: AbortSignal.timeout(10000)
    });
    const status = await statusResponse.json().catch(() => ({}));
    if (!statusResponse.ok || status.serverId !== MAIN_SERVER_ID) {
      return NextResponse.json({ error: "Защитная остановка: Worker не подтвердил точный ID основного сервера." }, { status: 503 });
    }
    if (status.generationInProgress) return NextResponse.json({ error: "Генерация уже выполняется." }, { status: 409 });

    const response = await fetch(new URL("/generate", base), {
      method: "POST",
      headers: { Authorization: `Bearer ${key}` },
      cache: "no-store",
      signal: AbortSignal.timeout(15000)
    });
    const data = await response.json().catch(() => ({}));
    if (data.serverId !== MAIN_SERVER_ID) return NextResponse.json({ error: "Worker не подтвердил ID основного сервера; команда не считается выполненной." }, { status: 502 });
    return NextResponse.json(data, { status: response.status });
  } catch (error) {
    const message = error instanceof Error ? error.message : "World generation failed";
    return NextResponse.json({ error: message }, { status: 502 });
  }
}
