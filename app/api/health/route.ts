import { NextResponse } from "next/server";
export async function GET() {
  return NextResponse.json({ ok: true, service: "minecraft-server-panel", configured: {
    database: Boolean(process.env.DATABASE_URL),
    exaroton: Boolean(process.env.EXAROTON_API_TOKEN)
  }});
}
