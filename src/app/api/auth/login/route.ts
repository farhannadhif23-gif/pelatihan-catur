import { NextRequest, NextResponse } from "next/server";
import {
  authenticateUser,
  checkLoginRateLimit,
  clearFailedLogins,
  recordFailedLogin,
  SESSION_COOKIE_NAME,
  signSessionToken,
} from "@/lib/auth";

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as {
      username?: string;
      password?: string;
      rememberMe?: boolean;
    };

    const username = (body.username ?? "").trim().toLowerCase();
    const password = body.password ?? "";
    const rememberMe = body.rememberMe !== false;

    if (!username || !password) {
      return NextResponse.json(
        { error: "Username dan password wajib diisi." },
        { status: 400 }
      );
    }

    const rateKey = username;
    const rate = checkLoginRateLimit(rateKey);
    if (!rate.allowed) {
      return NextResponse.json(
        {
          error: `Terlalu banyak percobaan gagal. Coba lagi dalam ${rate.retryAfterSec} detik.`,
        },
        { status: 429 }
      );
    }

    const authResult = authenticateUser(username, password);
    if ("error" in authResult) {
      if (authResult.error === "inactive") {
        return NextResponse.json(
          {
            error:
              "Akun ini sedang dinonaktifkan oleh Admin SSCI. Hubungi admin sekolah.",
          },
          { status: 403 }
        );
      }

      const remaining = recordFailedLogin(rateKey);
      return NextResponse.json(
        {
          error:
            remaining > 0
              ? `Username atau password salah. Sisa percobaan: ${remaining}x.`
              : "Akun dikunci sementara selama 5 menit karena terlalu banyak percobaan gagal.",
        },
        { status: 401 }
      );
    }

    clearFailedLogins(rateKey);
    const { token, maxAge } = signSessionToken(authResult.user, rememberMe);

    const isHttps =
      req.nextUrl.protocol === "https:" ||
      req.headers.get("x-forwarded-proto") === "https";

    const res = NextResponse.json({
      authenticated: true,
      user: authResult.user,
      expiresInDays: Math.round(maxAge / 86400),
    });

    res.cookies.set({
      name: SESSION_COOKIE_NAME,
      value: token,
      httpOnly: true,
      sameSite: "lax",
      secure: isHttps,
      path: "/",
      maxAge,
      expires: new Date(Date.now() + maxAge * 1000),
    });
    return res;
  } catch {
    return NextResponse.json(
      { error: "Permintaan login tidak valid." },
      { status: 400 }
    );
  }
}
