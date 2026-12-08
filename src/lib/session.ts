/**
 * Stateless admin session: a compact token `base64url(payload).base64url(sig)`
 * signed with HMAC-SHA256 using `AUTH_SECRET`.
 *
 * Uses the Web Crypto API (available in both the Node runtime and the Edge
 * runtime), so a single verifier protects the console pages (middleware) and the
 * write APIs (route handlers). No new dependency, and no secret is read at
 * module load time so the module is importable from middleware and testable in
 * isolation.
 */
export interface SessionPayload {
  /** Subject: the administrator username. */
  sub: string;
  /** Administrator id (nullable in the schema; optional here). */
  sid?: string;
  /** Role; currently only "admin". */
  role: string;
  /** Issued-at, seconds since epoch. */
  iat: number;
  /** Expiry, seconds since epoch. */
  exp: number;
}

const ALGORITHM = "HS256";
const encoder = new TextEncoder();
const decoder = new TextDecoder();

function bytesToBase64Url(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function base64UrlToBytes(value: string): Uint8Array {
  const normalized = value.replace(/-/g, "+").replace(/_/g, "/");
  const padded = normalized + "=".repeat((4 - (normalized.length % 4)) % 4);
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
  return bytes;
}

function base64UrlEncodeString(value: string): string {
  return bytesToBase64Url(encoder.encode(value));
}

function base64UrlDecodeString(value: string): string {
  return decoder.decode(base64UrlToBytes(value));
}

async function hmac(encodedPayload: string, secret: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    "raw",
    encoder.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const signature = await crypto.subtle.sign("HMAC", key, encoder.encode(encodedPayload));
  return bytesToBase64Url(new Uint8Array(signature));
}

function safeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let index = 0; index < a.length; index += 1) diff |= a.charCodeAt(index) ^ b.charCodeAt(index);
  return diff === 0;
}

/** Create a signed session token valid for `ttlSeconds` from now. */
export async function createSessionToken(
  payload: Omit<SessionPayload, "iat" | "exp">,
  secret: string,
  ttlSeconds: number,
  nowSeconds: number = Math.floor(Date.now() / 1000),
): Promise<string> {
  if (!secret) throw new Error("AUTH_SECRET tidak dikonfigurasi.");
  const full: SessionPayload = { ...payload, iat: nowSeconds, exp: nowSeconds + Math.max(1, Math.floor(ttlSeconds)) };
  const encoded = base64UrlEncodeString(JSON.stringify(full));
  return `${encoded}.${await hmac(encoded, secret)}`;
}

/**
 * Verify a session token. Returns the payload when the signature is valid and the
 * token has not expired, otherwise null. Never throws on malformed input.
 */
export async function verifySessionToken(
  token: string | undefined | null,
  secret: string | undefined | null,
  nowSeconds: number = Math.floor(Date.now() / 1000),
): Promise<SessionPayload | null> {
  if (!token || !secret) return null;
  const dot = token.indexOf(".");
  if (dot <= 0 || dot === token.length - 1) return null;

  const encoded = token.slice(0, dot);
  const signature = token.slice(dot + 1);
  let expected: string;
  try {
    expected = await hmac(encoded, secret);
  } catch {
    return null;
  }
  if (!safeEqual(signature, expected)) return null;

  let parsed: unknown;
  try {
    parsed = JSON.parse(base64UrlDecodeString(encoded));
  } catch {
    return null;
  }
  if (!isSessionPayload(parsed)) return null;
  if (parsed.exp <= nowSeconds) return null;
  return parsed;
}

function isSessionPayload(value: unknown): value is SessionPayload {
  if (typeof value !== "object" || value === null) return false;
  const candidate = value as Record<string, unknown>;
  return (
    typeof candidate.sub === "string" &&
    candidate.sub.trim() !== "" &&
    typeof candidate.role === "string" &&
    typeof candidate.iat === "number" &&
    typeof candidate.exp === "number" &&
    (candidate.sid === undefined || typeof candidate.sid === "string")
  );
}

export const SESSION_ALGORITHM = ALGORITHM;
export const SESSION_COOKIE = "reconshield_session";
/** Session lifetime: 2 days (the value the team chose). */
export const SESSION_TTL_SECONDS = 48 * 60 * 60;