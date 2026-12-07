import "server-only";
import { createHash, randomBytes, randomInt, timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { assertSameOrigin } from "@/lib/auth";

const TEST_SERVER_ID = "w7JWUlYg9Luu5cCW";
const EXAROTON_API = "https://api.exaroton.com/v1";

function safeEqual(a: string, b: string) {
  const left = createHash("sha256").update(a).digest();
  const right = createHash("sha256").update(b).digest();
  return timingSafeEqual(left, right);
}

function requiredEnv(name: string) {
  const value = process.env[name];
  if (!value) throw new Error(`${name} is not configured`);
  return value;
}

export async function POST(request: Request) {
  try {
    await assertSameOrigin();

    const expectedKey = requiredEnv("EXAROTON_WORLD_REGENERATION_KEY");
    const suppliedKey = request.headers.get("x-world-regeneration-key") ?? "";
    if (!safeEqual(suppliedKey, expectedKey)) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const body = await request.json().catch(() => ({})) as { confirm?: string };
    if (body.confirm !== "REGENERATE_TEST_WORLD") {
      return NextResponse.json({ error: "Explicit confirmation is required" }, { status: 400 });
    }

    const apiToken = requiredEnv("EXAROTON_API_TOKEN");
    const statusResponse = await fetch(`${EXAROTON_API}/servers/${TEST_SERVER_ID}/`, {
      headers: { Authorization: `Bearer ${apiToken}` },
      cache: "no-store"
    });
    const statusEnvelope = await statusResponse.json() as {
      success?: boolean;
      error?: string | null;
      data?: { id?: string; status?: number } | null;
    };
    if (!statusResponse.ok || !statusEnvelope.success || statusEnvelope.data?.id !== TEST_SERVER_ID) {
      return NextResponse.json({ error: "Could not verify the designated test server" }, { status: 502 });
    }
    if (statusEnvelope.data.status !== 0) {
      return NextResponse.json({ error: "Test server must be fully offline before world regeneration" }, { status: 409 });
    }

    const token = requiredEnv("EXAROTON_WORLD_TOKEN");
    const sec = requiredEnv("EXAROTON_WORLD_SEC");
    const cookie = requiredEnv("EXAROTON_COOKIE");
    const seed = randomBytes(8).readBigInt64BE().toString();

    const config = {
      "level-name": "world",
      "level-seed": seed,
      "generator-settings": "{}",
      "level-type": "minecraft:normal",
      "generate-structures": "true",
      "initial-enabled-packs": "vanilla",
      "hardcore": "true"
    };

    const url = new URL("https://exaroton.com/ajax/server/worlds/generate");
    url.searchParams.set("TOKEN", token);
    url.searchParams.set("SEC", sec);
    url.searchParams.set("SERVER", TEST_SERVER_ID);

    const generationResponse = await fetch(url, {
      method: "POST",
      headers: {
        Accept: "*/*",
        "Content-Type": "application/json",
        Cookie: cookie,
        Origin: "https://exaroton.com",
        Referer: `https://exaroton.com/servers/${TEST_SERVER_ID}/worlds/`
      },
      body: JSON.stringify({ config: JSON.stringify(config) }),
      cache: "no-store",
      redirect: "manual"
    });

    const responseText = await generationResponse.text();
    if (!generationResponse.ok || generationResponse.status >= 300) {
      // Do not return or log upstream response bodies; they may contain session details.
      return NextResponse.json({
        error: `Exaroton rejected the generation request (HTTP ${generationResponse.status})`
      }, { status: 502 });
    }

    return NextResponse.json({
      ok: true,
      serverId: TEST_SERVER_ID,
      seed,
      hardcore: true,
      message: "Generation request accepted. Verify completion in Exaroton before starting the server."
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "World generation failed";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
