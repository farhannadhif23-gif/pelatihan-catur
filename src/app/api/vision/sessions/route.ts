import { NextRequest, NextResponse } from "next/server";
import { apiErrorResponse } from "@/lib/server/errors";
import { getServerSession, isSameOriginRequest } from "@/lib/auth";
import {
  getWorkspacePayload,
  listVisionSessions,
  listVisionSessionsForStudents,
  saveVisionSession,
} from "@/lib/db/repository";
import type { StudentRecord, VisionMode } from "@/types/ssci";

const ALLOWED_VISION_MODES = new Set<VisionMode>([
  "coord_sprint",
  "fide_san",
  "piece_vision",
]);
const ALLOWED_ORIENTATIONS = new Set(["white", "black", "random"]);

export async function GET(req: NextRequest) {
  const session = await getServerSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const requestedStudentId = req.nextUrl.searchParams.get("studentId") ?? undefined;
  const rawMode = req.nextUrl.searchParams.get("mode");
  const mode =
    rawMode && ALLOWED_VISION_MODES.has(rawMode as VisionMode)
      ? (rawMode as VisionMode)
      : undefined;
  const scope = req.nextUrl.searchParams.get("scope") ?? "student";

  const isStaff = session.role === "admin";
  const selfId = session.studentId || session.id;

  if (!isStaff && requestedStudentId && requestedStudentId !== selfId) {
    return NextResponse.json(
      { error: "Akses ditolak: Anda hanya boleh melihat skor sendiri." },
      { status: 403 }
    );
  }

  if (scope === "all") {
    if (isStaff) {
      const allSessions = await listVisionSessions(undefined, mode);
      return NextResponse.json({ sessions: allSessions });
    }
    // Least privilege for students: scope=all only returns sessions within the student's own class
    const ws = await getWorkspacePayload();
    const students = Array.isArray(ws?.students)
      ? (ws.students as StudentRecord[])
      : [];
    const selfRecord = students.find((s) => s.id === selfId);
    const selfClassId = selfRecord?.classId;
    const allowedIds = [selfId];
    if (selfClassId) {
      for (const s of students) {
        if (s.classId === selfClassId && s.id !== selfId) allowedIds.push(s.id);
      }
    }
    const sessions = await listVisionSessionsForStudents(allowedIds, mode);
    return NextResponse.json({ sessions });
  }

  const studentId = isStaff ? requestedStudentId || selfId : selfId;
  const sessions = await listVisionSessions(studentId, mode);
  return NextResponse.json({ sessions });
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
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const body = (await req.json()) as {
      studentId?: string;
      mode?: VisionMode;
      durationSec?: number;
      orientation?: "white" | "black" | "random";
      hideLabels?: boolean;
      score?: number;
      attempts?: number;
      accuracyPct?: number;
    };

    if (!body.mode || !ALLOWED_VISION_MODES.has(body.mode)) {
      return NextResponse.json(
        { error: "Mode Board Vision tidak valid." },
        { status: 400 }
      );
    }

    const isStaff = session.role === "admin";
    const studentId = isStaff
      ? body.studentId || session.studentId || session.id
      : session.studentId || session.id;

    const rawDuration = Number(body.durationSec ?? 30);
    const durationSec = Number.isFinite(rawDuration)
      ? Math.min(300, Math.max(10, Math.round(rawDuration)))
      : 30;
    const rawAttempts = Number(body.attempts ?? 0);
    const attempts = Number.isFinite(rawAttempts)
      ? Math.min(600, Math.max(0, Math.round(rawAttempts)))
      : 0;
    const rawScore = Number(body.score ?? 0);
    const score = Number.isFinite(rawScore)
      ? Math.min(attempts > 0 ? attempts : 500, Math.max(0, Math.round(rawScore)))
      : 0;
    const accuracyPct =
      attempts > 0 ? Math.min(100, Math.max(0, Math.round((score / attempts) * 100))) : 0;
    const orientation =
      body.orientation && ALLOWED_ORIENTATIONS.has(body.orientation)
        ? body.orientation
        : "white";

    const saved = await saveVisionSession({
      studentId,
      mode: body.mode,
      durationSec,
      orientation,
      hideLabels: Boolean(body.hideLabels),
      score,
      attempts,
      accuracyPct,
    });

    return NextResponse.json({ session: saved }, { status: 201 });
  } catch (error) {
    return apiErrorResponse(error, "/api/vision/sessions", "Gagal menyimpan skor Board Vision.");
  }
}
