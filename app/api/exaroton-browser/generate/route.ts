import { NextResponse } from "next/server";
import { assertSameOrigin } from "@/lib/auth";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";\nexport const maxDuration = 300;

export async function POST() {
  try {
    await assertSameOrigin();
    const base = process.env.EXAROTON_BROWSER_WORKER_URL;
    const key = process.env.EXAROTON_BROWSER_WORKER_KEY;
    if (!base || !key) {
      return NextResponse.json({ error: "Браузерный сервис ещё не подключён" }, { status: 503 });
    }
    const response = await fetch(new URL("/generate", base), {
      method: "POST",
      headers: { Authorization: `Bearer ${key}` },
      cache: "no-store",
      signal: AbortSignal.timeout(180000)
    });
    const data = await response.json().catch(() => ({}));
    return NextResponse.json(data, { status: response.status });
  } catch (error) {
    const message = error instanceof Error ? error.message : "World generation failed";
    return NextResponse.json({ error: message }, { status: 502 });
  }
}
