import { NextResponse } from "next/server";
import { assertSameOrigin, destroySession } from "@/lib/auth";
export async function POST() {
  try { await assertSameOrigin(); await destroySession(); return NextResponse.json({ ok: true }); }
  catch { return NextResponse.json({ error: "Bad request" }, { status: 400 }); }
}
