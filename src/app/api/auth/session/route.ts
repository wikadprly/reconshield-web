import { getSessionUser } from "@/lib/auth";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/** Return the signed-in administrator (username + role), or null. */
export async function GET() {
  const session = await getSessionUser();
  return Response.json({
    data: session ? { username: session.sub, role: session.role } : null,
  });
}