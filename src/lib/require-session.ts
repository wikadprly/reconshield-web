import "server-only";

import { actorFromSession, getSessionUser } from "@/lib/auth";
import type { SessionPayload } from "@/lib/session";

export interface RequireSessionResult {
  session: SessionPayload;
  actor: { administrator: string; administratorId?: string };
}

/**
 * Guard for write route handlers: only an authenticated administrator may pass.
 * Returns a ready-to-send 401 Response when there is no valid session, so routes
 * can `if (guard instanceof Response) return guard;`.
 */
export async function requireAdminSession(): Promise<RequireSessionResult | Response> {
  const session = await getSessionUser();
  if (!session) {
    return Response.json({ error: "Sesi tidak valid atau sudah berakhir. Silakan masuk kembali." }, { status: 401 });
  }
  if (session.role !== "admin") {
    return Response.json({ error: "Akses ditolak: hanya administrator yang dapat melakukan aksi ini." }, { status: 403 });
  }
  return { session, actor: actorFromSession(session)! };
}