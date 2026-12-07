import { NextResponse } from "next/server";
import { timingSafeEqual, scryptSync } from "node:crypto";
import { assertSameOrigin, createSession } from "@/lib/auth";

function verifyPassword(password: string, encoded: string) {
  const [salt, expectedHex] = encoded.split(":");
  if (!salt || !expectedHex || !/^[a-f0-9]{128}$/i.test(expectedHex)) return false;
  const actual = scryptSync(password, salt, 64);
  const expected = Buffer.from(expectedHex, "hex");
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}

export async function POST(request: Request) {
  try {
    await assertSameOrigin();
    const encoded = process.env.PANEL_PASSWORD_HASH;
    if (!encoded) return NextResponse.json({ error: "Panel login is not configured" }, { status: 503 });
    const body = await request.json() as { password?: string };
    if (typeof body.password !== "string" || body.password.length > 256 || !verifyPassword(body.password, encoded)) {
      return NextResponse.json({ error: "Неверный пароль" }, { status: 401 });
    }
    await createSession();
    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json({ error: "Не удалось выполнить вход" }, { status: 400 });
  }
}
