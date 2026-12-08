import { cookies } from "next/headers";

import { authenticate, createSessionForUser } from "@/lib/auth";
import { env } from "@/lib/env";
import { createRateLimiter, type RateLimiter } from "@/lib/rate-limit";
import { SESSION_COOKIE } from "@/lib/session";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/**
 * Per-IP login throttle. A global limiter would let one client lock everyone
 * out, so each address gets its own small sliding window. Memory-only (the lab
 * runs one instance); a restart simply clears the counters.
 */
const attemptLimiters = new Map<string, RateLimiter>();

function limiterFor(address: string): RateLimiter {
  const existing = attemptLimiters.get(address);
  if (existing) return existing;
  const created = createRateLimiter({ limit: 5, windowMs: 60_000 });
  attemptLimiters.set(address, created);
  return created;
}

function clientAddress(request: Request): string {
  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded) return forwarded.split(",")[0]!.trim();
  return request.headers.get("x-real-ip") ?? "local";
}

export async function POST(request: Request) {
  const limiter = limiterFor(clientAddress(request));
  const decision = limiter.tryAcquire();
  if (!decision.allowed) {
    return Response.json(
      { error: "Terlalu banyak percobaan masuk. Coba lagi sebentar lagi." },
      { status: 429, headers: { "Retry-After": String(Math.ceil(decision.retryAfterMs / 1000)) } },
    );
  }

  let body: { username?: unknown; password?: unknown };
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "Body harus berupa JSON yang valid." }, { status: 400 });
  }

  const username = typeof body.username === "string" ? body.username : "";
  const password = typeof body.password === "string" ? body.password : "";
  if (username.trim() === "" || password === "") {
    return Response.json({ error: "Username dan password wajib diisi." }, { status: 400 });
  }

  let user;
  try {
    user = await authenticate(username, password);
  } catch (error) {
    console.error("[auth] login failed:", error);
    return Response.json({ error: "Database tidak tersedia; coba lagi nanti." }, { status: 503 });
  }

  if (!user) {
    return Response.json({ error: "Username atau password salah." }, { status: 401 });
  }

  let session;
  try {
    session = await createSessionForUser(user);
  } catch (error) {
    console.error("[auth] cannot create session:", error);
    return Response.json({ error: "Konfigurasi autentikasi tidak lengkap (AUTH_SECRET)." }, { status: 500 });
  }

  const store = await cookies();
  store.set(SESSION_COOKIE, session.token, {
    httpOnly: true,
    sameSite: "lax",
    secure: env.authCookieSecure(),
    path: "/",
    maxAge: session.maxAgeSeconds,
  });

  return Response.json({ data: { username: user.username, role: user.role } });
}