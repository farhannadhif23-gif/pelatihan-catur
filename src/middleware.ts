import { NextRequest, NextResponse } from "next/server";
import {
  getMiddlewareSecret,
  SESSION_COOKIE_NAME,
  verifySessionTokenOffline,
} from "@/lib/session-token";

/**
 * Keeps the landing page static: the "already signed in" redirect lives here, on a
 * signature-and-expiry check only (no store access in the Edge runtime). Nothing is granted by
 * this redirect; /learn and /admin still run the live session check.
 */
export async function middleware(req: NextRequest) {
  if (req.nextUrl.pathname !== "/") return NextResponse.next();
  const secret = getMiddlewareSecret();
  if (!secret) return NextResponse.next();

  const claims = await verifySessionTokenOffline(
    req.cookies.get(SESSION_COOKIE_NAME)?.value,
    secret
  );
  if (!claims) return NextResponse.next();

  return NextResponse.redirect(
    new URL(claims.role === "admin" ? "/admin" : "/learn", req.nextUrl)
  );
}

export const config = { matcher: ["/"] };
