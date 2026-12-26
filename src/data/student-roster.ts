import fs from "node:fs";
import path from "node:path";
import { createEmptyThemeStats, type StudentRecord } from "@/types/ssci";

export function makeStudentRecord(
  id: string,
  username: string,
  name: string,
  classId: string,
  puzzleRating = classId === "cls-inter-sabtu-2" ? 1000 : 800
): StudentRecord {
  return {
    id,
    username: username.toLowerCase(),
    name,
    age: classId === "cls-inter-sabtu-2" ? 11 : 9,
    classId,
    xp: 0,
    weeklyXp: 0,
    streak: 0,
    longestStreak: 0,
    streakFreezeLeft: 1,
    puzzleRating,
    lastActive: "Siap latihan",
    lastActiveDate: "2026-12-12",
    completedLessons: {},
    solvedPuzzleIds: [],
    puzzleStars: {},
    completedDrillIds: [],
    sparringWins: {},
    placementDone: false,
    themeStats: createEmptyThemeStats(),
    assignmentProgress: {},
    earnedBadgeIds: [],
    aiCoachQuotaUsedToday: 0,
    aiCoachDailyLimit: 8,
  };
}

interface LocalStudent {
  studentId: string;
  username: string;
  name: string;
  classId: string;
}

const rosterPath = path.join(process.cwd(), "data", "ssci-roster.local.json");
const localRoster = fs.existsSync(rosterPath)
  ? (JSON.parse(fs.readFileSync(rosterPath, "utf8")) as { students: LocalStudent[] })
  : { students: [] };

export const INITIAL_STUDENTS = localRoster.students.map(
  ({ studentId, username, name, classId }) =>
    makeStudentRecord(studentId, username, name, classId)
);
