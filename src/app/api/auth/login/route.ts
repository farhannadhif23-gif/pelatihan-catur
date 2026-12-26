import { NextRequest, NextResponse } from "next/server";
import {
  authenticateUser,
  clearLoginAttempt,
  isHttpsRequest,
  isSameOriginRequest,
  MAX_PASSWORD_LENGTH,
  reserveLoginAttempt,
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

    const username = typeof body?.username === "string" ? body.username.trim().toLowerCase() : "";
    const password = typeof body?.password === "string" ? body.password : "";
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

    const ipRate = await reserveLoginAttempt(rateKey, username);
    const acctRate = ipRate.allowed
      ? await reserveLoginAttempt(accountRateKey, username, ACCOUNT_MAX_ATTEMPTS, ACCOUNT_LOCK_WINDOW_MS)
      : ipRate;
    if (!ipRate.allowed || !acctRate.allowed) {
      const retryAfterSec = Math.max(ipRate.retryAfterSec, acctRate.retryAfterSec);
      return NextResponse.json(
        {
          error: `Terlalu banyak percobaan gagal. Coba lagi dalam ${retryAfterSec} detik.`,
        },
        { status: 429 }
      );
    }

    const authResult = await authenticateUser(username, password);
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

      const remaining = Math.min(ipRate.remaining, acctRate.remaining);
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

    const { token, maxAge } = signSessionToken(authResult.user, rememberMe);
    await Promise.all([clearLoginAttempt(rateKey), clearLoginAttempt(accountRateKey)]);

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
  } catch (error) {
    const invalidJson = error instanceof SyntaxError;
    return NextResponse.json(
      { error: invalidJson ? "Permintaan login tidak valid." : "Layanan login sedang tidak tersedia." },
      { status: invalidJson ? 400 : 503 }
    );
  }
}
