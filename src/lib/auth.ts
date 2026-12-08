import "server-only";

import bcrypt from "bcryptjs";
import { cookies } from "next/headers";

import { getPrisma } from "@/db/prisma";
import { env } from "@/lib/env";
import {
  createSessionToken,
  SESSION_COOKIE,
  verifySessionToken,
  type SessionPayload,
} from "@/lib/session";

export interface AuthenticatedUser {
  id: string;
  username: string;
  role: string;
}

/**
 * Verify a username/password pair against the `users` table. Passwords are only
 * ever compared against the stored bcrypt hash; the plaintext is never logged or
 * persisted. Returns null for both "no such user" and "wrong password" so the
 * caller cannot distinguish the two.
 */
export async function authenticate(username: string, password: string): Promise<AuthenticatedUser | null> {
  const normalized = username.trim();
  if (normalized === "" || password === "") return null;

  const user = await getPrisma().user.findUnique({ where: { username: normalized } });
  if (!user) return null;

  const matches = await bcrypt.compare(password, user.passwordHash);
  if (!matches) return null;

  return { id: user.id, username: user.username, role: user.role };
}

export interface SessionCookie {
  token: string;
  maxAgeSeconds: number;
}

/** Build a signed session token for an authenticated user (2 days by default). */
export async function createSessionForUser(user: AuthenticatedUser): Promise<SessionCookie> {
  const secret = env.authSecret();
  if (!secret) throw new Error("AUTH_SECRET belum dikonfigurasi.");
  const maxAgeSeconds = Math.floor(env.authSessionTtlHours() * 3600);
  const token = await createSessionToken(
    { sub: user.username, sid: user.id, role: user.role },
    secret,
    maxAgeSeconds,
  );
  return { token, maxAgeSeconds };
}

/** Read and verify the session cookie of the current request, if any. */
export async function getSessionUser(): Promise<SessionPayload | null> {
  const store = await cookies();
  const token = store.get(SESSION_COOKIE)?.value;
  return verifySessionToken(token, env.authSecret());
}

/**
 * Map a session to the audit actor shape used by the service layer. Keeping this
 * in one place means every write records the real administrator instead of the
 * old hardcoded "admin lokal" placeholder.
 */
export function actorFromSession(
  session: SessionPayload | null,
): { administrator: string; administratorId?: string } | undefined {
  if (!session) return undefined;
  return { administrator: session.sub, administratorId: session.sid };
}