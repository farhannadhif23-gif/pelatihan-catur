import {
  boolean,
  index,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
} from "drizzle-orm/pg-core";
import type { GameReviewPly } from "@/types/ssci";

const timestamptz = (name: string) => timestamp(name, { withTimezone: true });

export const ssciUsers = pgTable("ssci_users", {
  id: text("id").primaryKey(),
  username: text("username").notNull().unique(),
  fullName: text("full_name").notNull(),
  role: text("role").notNull(), // student | coach | admin
  passwordHash: text("password_hash"),
  salt: text("salt"),
  isActive: boolean("is_active").notNull().default(true),
  studentId: text("student_id"),
  classId: text("class_id"),
  xp: integer("xp").notNull().default(0),
  weeklyXp: integer("weekly_xp").notNull().default(0),
  streak: integer("streak").notNull().default(0),
  boardTheme: text("board_theme").notNull().default("wood"),
  soundMuted: boolean("sound_muted").notNull().default(false),
  ttsEnabled: boolean("tts_enabled").notNull().default(true),
  profileJson: jsonb("profile_json"),
  sessionVersion: integer("session_version").notNull().default(1),
  reportTokenVersion: integer("report_token_version").notNull().default(1),
  createdAt: timestamptz("created_at").defaultNow().notNull(),
  updatedAt: timestamptz("updated_at").defaultNow().notNull(),
});

export const ssciLoginAttempts = pgTable("ssci_login_attempts", {
  key: text("key").primaryKey(),
  username: text("username").notNull(),
  count: integer("count").notNull(),
  expiresAt: timestamptz("expires_at").notNull(),
}, (table) => [index("ssci_login_attempts_expires_idx").on(table.expiresAt)]);

export const ssciAiUsageDaily = pgTable("ssci_ai_usage_daily", {
  usageKey: text("usage_key").primaryKey(), // `${userId}:${yyyy-mm-dd}`
  userId: text("user_id").notNull(),
  usageDate: text("usage_date").notNull(), // Asia/Jakarta YYYY-MM-DD
  count: integer("count").notNull().default(0),
  updatedAt: timestamptz("updated_at").defaultNow().notNull(),
});

export const ssciWorkspaceState = pgTable("ssci_workspace_state", {
  key: text("key").primaryKey(),
  payload: jsonb("payload").notNull(),
  updatedAt: timestamptz("updated_at").defaultNow().notNull(),
});

export const ssciGames = pgTable("ssci_games", {
  id: text("id").primaryKey(),
  studentId: text("student_id").notNull(),
  source: text("source").notNull(), // bot | pgn_import
  opponentName: text("opponent_name").notNull(),
  botLevel: integer("bot_level"),
  playerColor: text("player_color").notNull(), // white | black
  result: text("result").notNull(), // win | loss | draw
  pgn: text("pgn").notNull(),
  accuracyWhite: integer("accuracy_white").notNull().default(0),
  accuracyBlack: integer("accuracy_black").notNull().default(0),
  playerAccuracy: integer("player_accuracy").notNull().default(0),
  blunderCount: integer("blunder_count").notNull().default(0),
  mistakeCount: integer("mistake_count").notNull().default(0),
  inaccuracyCount: integer("inaccuracy_count").notNull().default(0),
  brilliantCount: integer("brilliant_count").notNull().default(0),
  bestCount: integer("best_count").notNull().default(0),
  pliesJson: jsonb("plies_json").$type<GameReviewPly[]>().notNull(),
  createdAt: timestamptz("created_at").defaultNow().notNull(),
}, (table) => [
  index("ssci_games_student_created_idx").on(table.studentId, table.createdAt),
]);

export const ssciSrsCards = pgTable(
  "ssci_srs_cards",
  {
    id: text("id").primaryKey(),
    studentId: text("student_id").notNull(),
    sourceType: text("source_type").notNull(), // curriculum_puzzle | game_blunder
    sourceId: text("source_id"),
    sourceLabel: text("source_label").notNull(),
    theme: text("theme").notNull(),
    fen: text("fen").notNull(),
    solutionMovesJson: jsonb("solution_moves_json").$type<string[]>().notNull(),
    orientation: text("orientation").notNull(), // white | black
    hint: text("hint").notNull(),
    explanation: text("explanation").notNull(),
    stage: integer("stage").notNull().default(1), // 1 | 2 | 3 | 4
    cleanStreak: integer("clean_streak").notNull().default(0),
    status: text("status").notNull().default("learning"), // learning | mastered
    nextReviewAt: timestamptz("next_review_at").notNull(),
    lastReviewedAt: timestamptz("last_reviewed_at"),
    createdAt: timestamptz("created_at").defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex("ssci_srs_student_fen_idx").on(table.studentId, table.fen),
  ]
);

export const ssciVisionSessions = pgTable("ssci_vision_sessions", {
  id: text("id").primaryKey(),
  studentId: text("student_id").notNull(),
  mode: text("mode").notNull(), // coord_sprint | fide_san | piece_vision
  durationSec: integer("duration_sec").notNull(),
  orientation: text("orientation").notNull(), // white | black | random
  hideLabels: boolean("hide_labels").notNull().default(false),
  score: integer("score").notNull().default(0),
  attempts: integer("attempts").notNull().default(0),
  accuracyPct: integer("accuracy_pct").notNull().default(0),
  createdAt: timestamptz("created_at").defaultNow().notNull(),
}, (table) => [
  index("ssci_vision_student_created_idx").on(table.studentId, table.createdAt),
]);

export const ssciAiCache = pgTable("ssci_ai_cache", {
  cacheKey: text("cache_key").primaryKey(),
  contextType: text("context_type").notNull(),
  fen: text("fen").notNull(),
  moveUci: text("move_uci").notNull(),
  responseJson: jsonb("response_json").notNull(),
  hitCount: integer("hit_count").notNull().default(0),
  createdAt: timestamptz("created_at").defaultNow().notNull(),
  lastUsedAt: timestamptz("last_used_at").defaultNow().notNull(),
  expiresAt: timestamptz("expires_at").notNull(),
}, (table) => [
  index("ssci_ai_cache_last_used_idx").on(table.lastUsedAt),
  index("ssci_ai_cache_expires_idx").on(table.expiresAt),
]);

export const ssciAttendance = pgTable(
  "ssci_attendance",
  {
    id: text("id").primaryKey(),
    classId: text("class_id").notNull(),
    studentId: text("student_id").notNull(),
    sessionDate: text("session_date").notNull(), // YYYY-MM-DD (Asia/Jakarta)
    status: text("status").notNull(), // present | excused | absent | holiday
    sppDeducted: integer("spp_deducted").notNull().default(0), // 1 for present/absent, 0 for excused/holiday
    instructorName: text("instructor_name").notNull().default(""),
    note: text("note").notNull().default(""),
    recordedBy: text("recorded_by").notNull().default("Admin SSCI"),
    updatedAt: timestamptz("updated_at").defaultNow().notNull(),
    voidedAt: timestamptz("voided_at"),
    voidedBy: text("voided_by"),
  },
  (table) => [
    uniqueIndex("ssci_attendance_cls_date_stu_idx").on(
      table.classId,
      table.sessionDate,
      table.studentId
    ),
    index("ssci_attendance_student_date_idx").on(table.studentId, table.sessionDate),
  ]
);

export const ssciSppLedger = pgTable("ssci_spp_ledger", {
  id: text("id").primaryKey(),
  studentId: text("student_id").notNull(),
  deltaSessions: integer("delta_sessions").notNull(),
  amountIdr: integer("amount_idr"),
  paymentDate: text("payment_date").notNull(), // YYYY-MM-DD (Asia/Jakarta)
  note: text("note").notNull().default(""),
  recordedBy: text("recorded_by").notNull().default("Admin SSCI"),
  createdAt: timestamptz("created_at").defaultNow().notNull(),
  voidedAt: timestamptz("voided_at"),
  voidedBy: text("voided_by"),
}, (table) => [
  index("ssci_spp_ledger_student_payment_idx").on(table.studentId, table.paymentDate),
]);
