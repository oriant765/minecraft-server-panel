import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";
import { cookies, headers } from "next/headers";

const COOKIE = "minecraft_panel_session";
const MAX_AGE_SECONDS = 60 * 60 * 24 * 7;

function secret() {
  const value = process.env.APP_SESSION_SECRET;
  if (!value || value.length < 32) throw new Error("APP_SESSION_SECRET must contain at least 32 characters");
  return value;
}

function signature(payload: string) {
  return createHmac("sha256", secret()).update(payload).digest("hex");
}

export async function createSession() {
  const payload = String(Math.floor(Date.now() / 1000));
  const jar = await cookies();
  jar.set(COOKIE, payload + "." + signature(payload), {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "strict",
    path: "/",
    maxAge: MAX_AGE_SECONDS
  });
}

export async function destroySession() {
  const jar = await cookies();
  jar.set(COOKIE, "", { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "strict", path: "/", maxAge: 0 });
}

export async function isAuthenticated() {
  const value = (await cookies()).get(COOKIE)?.value;
  if (!value) return false;
  const [payload, supplied] = value.split(".");
  if (!payload || !supplied || !/^\d{10,}$/.test(payload)) return false;
  const age = Math.floor(Date.now() / 1000) - Number(payload);
  if (age < 0 || age > MAX_AGE_SECONDS) return false;
  const expected = signature(payload);
  const a = Buffer.from(supplied, "hex");
  const b = Buffer.from(expected, "hex");
  return a.length === b.length && timingSafeEqual(a, b);
}

export async function requireAuth() {
  if (!(await isAuthenticated())) throw new Error("UNAUTHORIZED");
}

export async function assertSameOrigin(options: { allowMissingOrigin?: boolean } = {}) {
  const h = await headers();
  const origin = h.get("origin");
  const forwardedHost = h.get("x-forwarded-host");
  const requestHost = h.get("host");
  if (!origin && options.allowMissingOrigin) return;
  if (!origin || (!forwardedHost && !requestHost)) throw new Error("BAD_ORIGIN");

  let originUrl: URL;
  try {
    originUrl = new URL(origin);
  } catch {
    throw new Error("BAD_ORIGIN");
  }

  if (originUrl.protocol !== "https:" && originUrl.protocol !== "http:") {
    throw new Error("BAD_ORIGIN");
  }

  // Vercel may expose the public preview host and the internal request host
  // separately. Accept only an exact host match against either trusted header.
  const allowedHosts = [forwardedHost, requestHost]
    .filter((value): value is string => Boolean(value))
    .flatMap((value) => value.split(","))
    .map((value) => value.trim().toLowerCase());

  if (!allowedHosts.includes(originUrl.host.toLowerCase())) {
    throw new Error("BAD_ORIGIN");
  }
}
