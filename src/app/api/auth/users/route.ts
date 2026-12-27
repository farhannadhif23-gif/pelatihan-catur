import { NextRequest, NextResponse } from "next/server";
import { apiErrorResponse } from "@/lib/server/errors";
import {
  changeOwnPassword,
  clearLoginAttempt,
  createAccountByAdmin,
  createAccountsBulkByAdmin,
  deleteAccountByAdmin,
  getAccountByUsername,
  getServerSession,
  isAllowedRole,
  isHttpsRequest,
  isSameOriginRequest,
  listAllAccounts,
  MAX_PASSWORD_LENGTH,
  reserveLoginAttempt,
  resetAccountPassword,
  SESSION_COOKIE_NAME,
  setAccountActive,
  signSessionToken,
  type AuthRole,
} from "@/lib/auth";

const ALLOWED_ACTIONS = new Set([
  "create",
  "bulk_create",
  "reset_password",
  "change_own_password",
  "toggle_active",
  "delete",
]);

export async function GET() {
  const session = await getServerSession();
  if (!session) {
    return NextResponse.json({ error: "Sesi login diperlukan." }, { status: 401 });
  }
  if (session.role !== "admin") {
    return NextResponse.json(
      { error: "Akses ditolak. Hanya Admin SSCI yang dapat melihat daftar akun." },
      { status: 403 }
    );
  }
  const users = await listAllAccounts();
  return NextResponse.json({ users });
}

export async function POST(req: NextRequest) {
  if (!isSameOriginRequest(req)) {
    return NextResponse.json(
      { error: "Permintaan lintas situs (CSRF) ditolak." },
      { status: 403 }
    );
  }
  const session = await getServerSession();
  if (!session) {
    return NextResponse.json(
      { error: "Sesi login diperlukan." },
      { status: 401 }
    );
  }

  try {
    const body = (await req.json()) as {
      action?: string;
      username?: string;
      name?: string;
      currentPassword?: string;
      password?: string;
      role?: unknown;
      studentId?: string;
      age?: number;
      classId?: string;
      isActive?: boolean;
      items?: Array<{
        username: string;
        name: string;
        password: string;
        role?: unknown;
        studentId?: string;
        age?: number;
        classId?: string;
      }>;
    };

    const action = body.action?.trim();
    if (!action || !ALLOWED_ACTIONS.has(action)) {
      return NextResponse.json(
        { error: "Aksi tidak dikenali. Gunakan aksi manajemen akun yang valid." },
        { status: 400 }
      );
    }

    // 1. Self-service password change (both student & admin)
    if (action === "change_own_password") {
      const pwRateKey = `pwchg:${session.username}`;
      const rateCheck = await reserveLoginAttempt(pwRateKey, session.username);
      if (!rateCheck.allowed) {
        return NextResponse.json(
          {
            error: `Terlalu banyak percobaan ubah password. Coba lagi dalam ${rateCheck.retryAfterSec} detik.`,
          },
          { status: 429 }
        );
      }

      const currentPw = body.currentPassword ?? "";
      const newPw = body.password ?? "";
      if (
        currentPw.length > MAX_PASSWORD_LENGTH ||
        newPw.length > MAX_PASSWORD_LENGTH
      ) {
        return NextResponse.json(
          { error: `Password maksimal ${MAX_PASSWORD_LENGTH} karakter.` },
          { status: 400 }
        );
      }

      const result = await changeOwnPassword(session.username, currentPw, newPw);
      if (!result.ok) {
        return NextResponse.json({ error: result.error }, { status: 400 });
      }
      await clearLoginAttempt(pwRateKey);

      // Refresh ONLY caller's cookie with incremented sessionVersion; all other sessions are immediately revoked!
      const refreshed = signSessionToken(
        { ...session, sessionVersion: result.sessionVersion },
        true
      );
      const res = NextResponse.json({ ok: true });
      res.cookies.set(SESSION_COOKIE_NAME, refreshed.token, {
        httpOnly: true,
        sameSite: "lax",
        secure: isHttpsRequest(req),
        path: "/",
        maxAge: refreshed.maxAge,
        expires: new Date(Date.now() + refreshed.maxAge * 1000),
      });
      return res;
    }

    // 2. All staff account management requires Admin role
    if (session.role !== "admin") {
      return NextResponse.json(
        { error: "Akses ditolak. Hanya Admin SSCI yang dapat mengelola akun." },
        { status: 403 }
      );
    }

    if (action === "reset_password") {
      const targetUsername = (body.username ?? "").trim().toLowerCase();
      const targetAcc = await getAccountByUsername(targetUsername);
      if (!targetAcc) {
        return NextResponse.json(
          { error: "Akun tidak ditemukan." },
          { status: 404 }
        );
      }
      const result = await resetAccountPassword(targetUsername, body.password ?? "");
      if (!result.ok) {
        return NextResponse.json({ error: result.error }, { status: 400 });
      }
      return NextResponse.json({ ok: true });
    }

    if (action === "toggle_active") {
      const targetUser = (body.username ?? "").trim().toLowerCase();
      if (targetUser === session.username.toLowerCase()) {
        return NextResponse.json(
          { error: "Tidak dapat menonaktifkan akun Admin yang sedang digunakan." },
          { status: 400 }
        );
      }
      const result = await setAccountActive(targetUser, Boolean(body.isActive));
      if (!result.ok) {
        return NextResponse.json({ error: result.error }, { status: 400 });
      }
      return NextResponse.json({ ok: true, user: result.user });
    }

    if (action === "delete") {
      const targetUser = (body.username ?? "").trim().toLowerCase();
      if (targetUser === session.username.toLowerCase()) {
        return NextResponse.json(
          { error: "Tidak dapat menghapus akun Admin yang sedang aktif login." },
          { status: 400 }
        );
      }
      const result = await deleteAccountByAdmin(targetUser);
      if (!result.ok) {
        return NextResponse.json({ error: result.error }, { status: 400 });
      }
      return NextResponse.json({ ok: true });
    }

    if (action === "bulk_create") {
      const items = Array.isArray(body.items) ? body.items : [];
      if (items.length === 0) {
        return NextResponse.json(
          { error: "Daftar akun impor masih kosong." },
          { status: 400 }
        );
      }
      if (items.length > 100) {
        return NextResponse.json(
          { error: "Maksimal 100 akun per unggahan impor massal." },
          { status: 400 }
        );
      }
      const { created, errors } = await createAccountsBulkByAdmin(items);
      return NextResponse.json(
        {
          ok: errors.length === 0,
          partial: created.length > 0 && errors.length > 0,
          created,
          errors,
        },
        { status: created.length > 0 ? 201 : 400 }
      );
    }

    // action === "create"
    const requestedRole: AuthRole =
      body.role === undefined
        ? "student"
        : isAllowedRole(body.role)
        ? body.role
        : (null as unknown as AuthRole);

    if (!requestedRole) {
      return NextResponse.json(
        { error: "Role tidak valid. Hanya diperbolehkan 'student' atau 'admin'." },
        { status: 400 }
      );
    }

    const result = await createAccountByAdmin({
      username: body.username ?? "",
      name: body.name ?? "",
      password: body.password ?? "",
      role: requestedRole,
      studentId: requestedRole === "student" ? body.studentId : undefined,
      age: body.age,
      classId: body.classId,
    });

    if (!result.ok) {
      return NextResponse.json({ error: result.error }, { status: 400 });
    }

    return NextResponse.json({ ok: true, user: result.user }, { status: 201 });
  } catch (error) {
    return apiErrorResponse(error, "/api/auth/users", "Gagal menyimpan perubahan akun.");
  }
}
