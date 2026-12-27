import { INITIAL_ASSIGNMENTS, INITIAL_CLASSES } from "@/data/curriculum";
import type { SessionUser } from "@/lib/auth";
import {
  clampAiDailyLimit,
  getAiQuotaStatus,
  getStorageMode,
  getWorkspacePayload,
  getWorkspaceStudents,
  listSrsCards,
} from "@/lib/db/repository";
import type { TacticalPuzzle } from "@/types/ssci";

export interface WorkspaceSnapshotPayload {
  storageMode: "postgresql" | "local-server-json";
  workspace: Record<string, unknown>;
  srsDueCount: number;
  srsTotalCount: number;
  aiQuota: {
    used: number;
    limit: number;
    remaining: number;
    date: string;
  };
}

/**
 * Build role-scoped workspace snapshot for SSR page hydration and `/api/state/sync`.
 */
export async function buildWorkspaceSnapshotForSession(
  session: SessionUser
): Promise<WorkspaceSnapshotPayload> {
  const quotaUserId = session.studentId ?? session.id;
  const payload = await getWorkspacePayload();
  const [srsCards, aiQuota] = await Promise.all([
    session.studentId ? listSrsCards(session.studentId) : Promise.resolve([]),
    getAiQuotaStatus(quotaUserId, undefined, clampAiDailyLimit(payload?.globalAiDailyLimit)),
  ]);

  const nowMs = Date.now();
  const srsDueCount = srsCards.filter(
    (c) => c.status === "learning" && new Date(c.nextReviewAt).getTime() <= nowMs
  ).length;

  const students = getWorkspaceStudents(payload);
  let filteredWorkspace: Record<string, unknown> = { ...payload, students };

  // Least-privilege response filtering for student accounts:
  // never leak admin auditLogs, draft/needs_review puzzles, or private fields of other students.
  if (session.role === "student") {
    const rawPuzzles = Array.isArray(payload?.puzzles)
      ? (payload.puzzles as TacticalPuzzle[])
      : undefined;
    const selfId = session.studentId ?? session.id;
    const selfRecord = students.find((s) => s.id === selfId);
    const selfClassId = selfRecord?.classId;

    filteredWorkspace = {
      lessons: payload?.lessons,
      archivedLessonIds: payload?.archivedLessonIds,
      archivedPuzzleIds: payload?.archivedPuzzleIds,
      globalAiDailyLimit: aiQuota.limit,
      classes: (
        Array.isArray(payload?.classes) ? payload.classes : INITIAL_CLASSES
      ).filter((entry) => entry?.id === selfClassId),
      assignments: (
        Array.isArray(payload?.assignments)
          ? payload.assignments
          : INITIAL_ASSIGNMENTS
      ).filter((entry) => entry?.classId === selfClassId),
      puzzles: rawPuzzles?.filter(
        (p) => p.status !== "draft" && p.status !== "needs_review"
      ),
      students: students
        .filter(
          (s) => s.id === selfId || Boolean(selfClassId && s.classId === selfClassId)
        )
        .map((s) =>
          s.id === selfId
            ? {
                ...s,
                aiCoachQuotaUsedToday: aiQuota.used,
                aiCoachDailyLimit: aiQuota.limit,
              }
            : {
                id: s.id,
                name: s.name.split(" ")[0],
                classId: s.classId,
                weeklyXp: s.weeklyXp,
              }
        ),
    };
  }

  return {
    storageMode: getStorageMode(),
    workspace: filteredWorkspace,
    srsDueCount,
    srsTotalCount: srsCards.length,
    aiQuota,
  };
}
