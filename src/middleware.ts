import { NextRequest, NextResponse } from "next/server";
import { buildContentSecurityPolicy } from "@/lib/csp";
import {
  getMiddlewareSecret,
  SESSION_COOKIE_NAME,
  verifySessionTokenOffline,
} from "@/lib/session-token";

function createNonce(): string {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}

function withCsp(req: NextRequest, response: NextResponse, nonce: string, csp: string): NextResponse {
  response.headers.set("Content-Security-Policy", csp);
  response.headers.set("x-nonce", nonce);
  return response;
}

/**
 * Landing redirect stays signature-and-expiry only. Every HTML response also gets a
 * per-request CSP nonce so script-src no longer needs 'unsafe-inline'.
 */
export async function middleware(req: NextRequest) {
  const nonce = createNonce();
  const csp = buildContentSecurityPolicy(nonce, process.env.NODE_ENV === "production");
  const requestHeaders = new Headers(req.headers);
  requestHeaders.set("x-nonce", nonce);
  requestHeaders.set("Content-Security-Policy", csp);

  if (req.nextUrl.pathname === "/") {
    const secret = getMiddlewareSecret();
    if (secret) {
      const claims = await verifySessionTokenOffline(
        req.cookies.get(SESSION_COOKIE_NAME)?.value,
        secret
      );
      if (claims) {
        return withCsp(
          req,
          NextResponse.redirect(
            new URL(claims.role === "admin" ? "/admin" : "/learn", req.nextUrl)
          ),
          nonce,
          csp
        );
      }
    }
  }

  return withCsp(
    req,
    NextResponse.next({ request: { headers: requestHeaders } }),
    nonce,
    csp
  );
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|stockfish/|draco/|models/|.*\\..*).*)"],
};
