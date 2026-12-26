import { NextRequest, NextResponse } from "next/server";
import {
  authenticateUser,
  checkLoginRateLimit,
  clearFailedLogins,
  isHttpsRequest,
  isSameOriginRequest,
  MAX_PASSWORD_LENGTH,
  recordFailedLogin,
  SESSION_COOKIE_NAME,
  signSessionToken,
} from "@/lib/auth";

export async function POST(req: NextRequest) {
  if (!isSameOriginRequest(req)) {
    return NextResponse.json(
      { error: "Permintaan lintas situs (CSRF) ditolak." },
      { status: 403 }
    );
  }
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
    if (username.length > 100 || password.length > MAX_PASSWORD_LENGTH) {
      return NextResponse.json(
        { error: "Panjang username atau password melebihi batas yang diizinkan." },
        { status: 400 }
      );
    }

    const rawIp =
      req.headers.get("cf-connecting-ip")?.trim() ||
      req.headers.get("x-vercel-forwarded-for")?.split(",")[0]?.trim() ||
      req.headers.get("x-real-ip")?.trim() ||
      req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
      "local";
    // Dual rate limiting:
    // 1) IP + username (5 attempts / 5 min)
    // 2) Account-wide cap (15 attempts / 10 min) so rotating X-Forwarded-For cannot bypass brute-force protection
    const rateKey = `${rawIp}:${username}`;
    const accountRateKey = `acct:${username}`;
    const ACCOUNT_MAX_ATTEMPTS = 15;
    const ACCOUNT_LOCK_WINDOW_MS = 10 * 60 * 1000;

    const ipRate = checkLoginRateLimit(rateKey);
    const acctRate = checkLoginRateLimit(accountRateKey, ACCOUNT_MAX_ATTEMPTS);
    if (!ipRate.allowed || !acctRate.allowed) {
      const retryAfterSec = Math.max(ipRate.retryAfterSec, acctRate.retryAfterSec);
      return NextResponse.json(
        {
          error: `Terlalu banyak percobaan gagal. Coba lagi dalam ${retryAfterSec} detik.`,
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

      const remainingIp = recordFailedLogin(rateKey);
      const remainingAcct = recordFailedLogin(
        accountRateKey,
        ACCOUNT_MAX_ATTEMPTS,
        ACCOUNT_LOCK_WINDOW_MS
      );
      const remaining = Math.min(remainingIp, remainingAcct);
      return NextResponse.json(
        {
          error:
            remaining > 0
              ? `Username atau password salah. Sisa percobaan: ${remaining}x.`
              : "Akun dikunci sementara karena terlalu banyak percobaan gagal.",
        },
        { status: 401 }
      );
    }

    clearFailedLogins(rateKey);
    clearFailedLogins(accountRateKey);
    const { token, maxAge } = signSessionToken(authResult.user, rememberMe);

    const isHttps = isHttpsRequest(req);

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
