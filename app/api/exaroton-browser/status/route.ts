import { NextResponse } from "next/server";
import { assertSameOrigin } from "@/lib/auth";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    await assertSameOrigin({ allowMissingOrigin: true });
    const base = process.env.EXAROTON_BROWSER_WORKER_URL;
    const key = process.env.EXAROTON_BROWSER_WORKER_KEY;
    if (!base || !key) return NextResponse.json({ state: "not_configured", detail: "Браузерный сервис ещё не подключён" });
    const response = await fetch(new URL("/status", base), {
      headers: { Authorization: `Bearer ${key}` },
      cache: "no-store",
      signal: AbortSignal.timeout(10000)
    });
    const data = await response.json().catch(() => ({}));
    return NextResponse.json(data, { status: response.status });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Browser status unavailable";
    return NextResponse.json({ error: message }, { status: 502 });
  }
}
