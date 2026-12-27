import { NextRequest, NextResponse } from "next/server";
import {
  getServerSession,
  isHttpsRequest,
  isSameOriginRequest,
  revokeUserSessions,
  SESSION_COOKIE_NAME,
} from "@/lib/auth";
import { logError } from "@/lib/server/errors";

export async function POST(req: NextRequest) {
  if (!isSameOriginRequest(req)) {
    return NextResponse.json(
      { error: "Permintaan lintas situs (CSRF) ditolak." },
      { status: 403 }
    );
  }
  const session = await getServerSession();
  if (session) {
    // Logout must always clear the cookie. If the account store is unreachable the
    // session version cannot be bumped, but the user must not stay signed in locally.
    try {
      await revokeUserSessions(session.username);
    } catch (error) {
      logError("SESSION_REVOKE_FAILED", error, { route: "/api/auth/logout" });
    }
  }

  const isHttps = isHttpsRequest(req);

  const res = NextResponse.json({ ok: true });
  res.cookies.set({
    name: SESSION_COOKIE_NAME,
    value: "",
    httpOnly: true,
    sameSite: "lax",
    secure: isHttps,
    path: "/",
    maxAge: 0,
    expires: new Date(0),
  });
  return res;
}
