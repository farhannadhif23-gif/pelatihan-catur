import { NextRequest, NextResponse } from "next/server";
import {
  createAccountByStaff,
  deleteAccountByAdmin,
  getServerSession,
  listAllAccounts,
  resetAccountPassword,
  setAccountActive,
  type AuthRole,
} from "@/lib/auth";

export async function GET() {
  const session = await getServerSession();
  if (!session || (session.role !== "coach" && session.role !== "admin")) {
    return NextResponse.json(
      { error: "Akses ditolak." },
      { status: 403 }
    );
  }
  return NextResponse.json({ users: listAllAccounts() });
}

export async function POST(req: NextRequest) {
  const session = await getServerSession();
  if (!session || (session.role !== "coach" && session.role !== "admin")) {
    return NextResponse.json(
      {
        error:
          "Akses ditolak. Hanya Pelatih atau Admin SSCI yang dapat mengelola akun.",
      },
      { status: 403 }
    );
  }

  try {
    const body = (await req.json()) as {
      action?: "create" | "bulk_create" | "reset_password" | "toggle_active" | "delete";
      username?: string;
      name?: string;
      password?: string;
      role?: AuthRole;
      studentId?: string;
      isActive?: boolean;
      items?: Array<{
        username: string;
        name: string;
        password: string;
        role?: AuthRole;
        studentId?: string;
      }>;
    };

    if (body.action === "reset_password") {
      const result = resetAccountPassword(
        body.username ?? "",
        body.password ?? ""
      );
      if (!result.ok) {
        return NextResponse.json({ error: result.error }, { status: 400 });
      }
      return NextResponse.json({ ok: true });
    }

    if (body.action === "toggle_active") {
      if (session.role !== "admin") {
        return NextResponse.json(
          { error: "Hanya Admin SSCI yang dapat mengubah status aktif akun." },
          { status: 403 }
        );
      }
      const targetUser = (body.username ?? "").trim().toLowerCase();
      if (targetUser === session.username.toLowerCase()) {
        return NextResponse.json(
          { error: "Tidak dapat menonaktifkan akun Admin yang sedang digunakan." },
          { status: 400 }
        );
      }
      const result = setAccountActive(targetUser, Boolean(body.isActive));
      if (!result.ok) {
        return NextResponse.json({ error: result.error }, { status: 400 });
      }
      return NextResponse.json({ ok: true, user: result.user });
    }

    if (body.action === "delete") {
      if (session.role !== "admin") {
        return NextResponse.json(
          { error: "Hanya Admin SSCI yang dapat menghapus akun." },
          { status: 403 }
        );
      }
      const targetUser = (body.username ?? "").trim().toLowerCase();
      if (targetUser === session.username.toLowerCase()) {
        return NextResponse.json(
          { error: "Tidak dapat menghapus akun Admin yang sedang aktif login." },
          { status: 400 }
        );
      }
      const result = deleteAccountByAdmin(targetUser);
      if (!result.ok) {
        return NextResponse.json({ error: result.error }, { status: 400 });
      }
      return NextResponse.json({ ok: true });
    }

    if (body.action === "bulk_create") {
      if (session.role !== "admin") {
        return NextResponse.json(
          { error: "Import massal hanya tersedia untuk Admin SSCI." },
          { status: 403 }
        );
      }
      const items = body.items ?? [];
      const created = [];
      const errors: string[] = [];
      for (const item of items) {
        const res = createAccountByStaff({
          username: item.username,
          name: item.name,
          password: item.password,
          role: item.role ?? "student",
          studentId: item.studentId,
        });
        if (res.ok) created.push(res.user);
        else errors.push(`${item.username}: ${res.error}`);
      }
      return NextResponse.json(
        { ok: true, created, errors },
        { status: 201 }
      );
    }

    // Default: single create
    const requestedRole: AuthRole = body.role ?? "student";
    if (requestedRole !== "student" && session.role !== "admin") {
      return NextResponse.json(
        { error: "Hanya Admin SSCI yang dapat membuat akun Pelatih atau Admin." },
        { status: 403 }
      );
    }

    const result = createAccountByStaff({
      username: body.username ?? "",
      name: body.name ?? "",
      password: body.password ?? "",
      role: requestedRole,
      studentId: body.studentId,
    });

    if (!result.ok) {
      return NextResponse.json({ error: result.error }, { status: 400 });
    }
    return NextResponse.json({ ok: true, user: result.user }, { status: 201 });
  } catch {
    return NextResponse.json(
      { error: "Data akun tidak valid." },
      { status: 400 }
    );
  }
}
