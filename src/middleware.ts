import { NextResponse, type NextRequest } from "next/server";

import { SESSION_COOKIE, verifySessionToken } from "@/lib/session";

/**
 * Protects the console and the write APIs. Read APIs stay public (lab decision);
 * the login/logout endpoints, the health probe, and static assets are public.
 *
 * The Edge runtime cannot read server-only env helpers that import `node:*`, so
 * the secret is read directly from `process.env` here. The same HMAC verifier
 * used by the route handlers is reused, so the two never drift apart.
 */
const PUBLIC_PATHS = new Set<string>(["/login", "/api/auth/login", "/api/auth/logout", "/api/health"]);

function isProtected(pathname: string): boolean {
  if (PUBLIC_PATHS.has(pathname)) return false;
  if (pathname === "/" ) return true;
  if (pathname.startsWith("/api/")) return false; // write routes enforce auth themselves
  return true;
}

export async function middleware(request: NextRequest) {
  const { pathname, search } = request.nextUrl;

  if (!isProtected(pathname)) return NextResponse.next();

  const token = request.cookies.get(SESSION_COOKIE)?.value;
  const session = await verifySessionToken(token, process.env.AUTH_SECRET);

  if (session) return NextResponse.next();

  const url = request.nextUrl.clone();
  url.pathname = "/login";
  url.search = "";
  url.searchParams.set("next", `${pathname}${search}`);
  const response = NextResponse.redirect(url);
  if (token) response.cookies.delete(SESSION_COOKIE);
  return response;
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)"],
};