import bcrypt from "bcryptjs";
import { cookies } from "next/headers";

import { getPrisma } from "@/db/prisma";
import { requireAdminSession } from "@/lib/require-session";
import { SESSION_COOKIE } from "@/lib/session";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const MIN_PASSWORD_LENGTH = 10;

/**
 * Change the signed-in administrator's password. Requires the current password,
 * re-hashes with bcrypt (cost 12), then clears this session so the operator signs
 * in again with the new password.
 *
 * Note: other active sessions are not revoked (no token-version column in the
 * schema); they expire naturally within the 48-hour session lifetime.
 */
export async function POST(request: Request) {
  const guard = await requireAdminSession();
  if (guard instanceof Response) return guard;

  let body: { currentPassword?: unknown; newPassword?: unknown };
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "Body harus berupa JSON yang valid." }, { status: 400 });
  }

  const currentPassword = typeof body.currentPassword === "string" ? body.currentPassword : "";
  const newPassword = typeof body.newPassword === "string" ? body.newPassword : "";

  if (currentPassword === "" || newPassword === "") {
    return Response.json({ error: "Password saat ini dan password baru wajib diisi." }, { status: 400 });
  }
  if (newPassword.length < MIN_PASSWORD_LENGTH) {
    return Response.json({ error: `Password baru minimal ${MIN_PASSWORD_LENGTH} karakter.` }, { status: 400 });
  }
  if (newPassword === currentPassword) {
    return Response.json({ error: "Password baru harus berbeda dari password saat ini." }, { status: 400 });
  }

  const prisma = getPrisma();
  const user = await prisma.user.findUnique({ where: { username: guard.session.sub } });
  if (!user) {
    return Response.json({ error: "Akun tidak ditemukan." }, { status: 404 });
  }

  const matches = await bcrypt.compare(currentPassword, user.passwordHash);
  if (!matches) {
    return Response.json({ error: "Password saat ini salah." }, { status: 400 });
  }

  const passwordHash = await bcrypt.hash(newPassword, 12);
  await prisma.user.update({ where: { id: user.id }, data: { passwordHash } });

  const store = await cookies();
  store.delete(SESSION_COOKIE);

  return Response.json({
    ok: true,
    relogin: true,
    message: "Password diperbarui. Sesi ini diakhiri; silakan masuk dengan password baru.",
  });
}