import { describe, expect, it } from "vitest";
import { resolveSchoolStudents } from "./school-roster";
import type { StudentRecord } from "@/types/ssci";

const workspaceStudent = { id: "stu-ws", name: "Workspace" } as StudentRecord;
const fallbackStudent = { id: "stu-local", name: "Lokal" } as StudentRecord;

describe("resolveSchoolStudents", () => {
  it("uses the workspace list when it is non-empty", () => {
    const result = resolveSchoolStudents(
      { students: [workspaceStudent] },
      { production: true, fallback: [fallbackStudent] }
    );
    expect(result).toEqual({ ok: true, students: [workspaceStudent] });
  });

  it("refuses the local roster fallback in production when the workspace is empty", () => {
    const result = resolveSchoolStudents(null, {
      production: true,
      fallback: [fallbackStudent],
    });
    expect(result).toEqual({ ok: false, error: "Roster belum tersedia." });
  });

  it("falls back to the local roster outside production", () => {
    const result = resolveSchoolStudents(
      { students: [] },
      { production: false, fallback: [fallbackStudent] }
    );
    expect(result).toEqual({ ok: true, students: [fallbackStudent] });
  });
});
