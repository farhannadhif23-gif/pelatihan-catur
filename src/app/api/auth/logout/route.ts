import { NextRequest, NextResponse } from "next/server";
import {
  getServerSession,
  isHttpsRequest,
  isSameOriginRequest,
  revokeUserSessions,
  SESSION_COOKIE_NAME,
} from "@/lib/auth";

export async function POST(req: NextRequest) {
  if (!isSameOriginRequest(req)) {
    return NextResponse.json(
      { error: "Permintaan lintas situs (CSRF) ditolak." },
      { status: 403 }
    );
  }
  const session = await getServerSession();
  if (session) {
    await revokeUserSessions(session.username);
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
