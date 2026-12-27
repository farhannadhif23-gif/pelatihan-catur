import { drizzle, type PostgresJsDatabase } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import * as schema from "@/lib/db/schema";
import { logError } from "@/lib/server/errors";

const globalDb = globalThis as unknown as {
  __ssciPgClient?: postgres.Sql;
  __ssciDrizzle?: PostgresJsDatabase<typeof schema>;
  __ssciPgBootstrapped?: boolean;
  __ssciPgBootstrap?: Promise<boolean>;
};

/**
 * Thrown when DATABASE_URL is configured but PostgreSQL cannot be reached.
 * Callers must surface this as an error and never fall back to the local JSON store.
 */
export class StoreUnavailableError extends Error {
  readonly code = "DB_UNAVAILABLE";
  constructor() {
    super("Penyimpanan PostgreSQL tidak tersedia.");
    this.name = "StoreUnavailableError";
  }
}

export function isPostgresConfigured(): boolean {
  const url = process.env.DATABASE_URL?.trim();
  return Boolean(url && (url.startsWith("postgres://") || url.startsWith("postgresql://")));
}

export function getDb(): PostgresJsDatabase<typeof schema> | null {
  if (!isPostgresConfigured()) return null;
  if (!globalDb.__ssciDrizzle) {
    const url = process.env.DATABASE_URL!.trim();
    const client = postgres(url, {
      max: 5,
      idle_timeout: 20,
      connect_timeout: 8,
      prepare: false,
    });
    globalDb.__ssciPgClient = client;
    globalDb.__ssciDrizzle = drizzle(client, { schema });
  }
  return globalDb.__ssciDrizzle;
}

export async function ensurePostgresTables(): Promise<boolean> {
  if (!isPostgresConfigured()) return false;
  if (globalDb.__ssciPgBootstrapped) return true;
  return (globalDb.__ssciPgBootstrap ??= bootstrapPostgresTables().finally(() => {
    globalDb.__ssciPgBootstrap = undefined;
  }));
}

async function bootstrapPostgresTables(): Promise<boolean> {
  try {
    getDb();
    const sql = globalDb.__ssciPgClient;
    if (!sql) return false;
    await sql.begin(async (tx) => {
      await tx`SELECT pg_advisory_xact_lock(91204, 1)`;
      await tx.unsafe(`
      CREATE TABLE IF NOT EXISTS ssci_users (
        id TEXT PRIMARY KEY,
        username TEXT NOT NULL UNIQUE,
        full_name TEXT NOT NULL,
        role TEXT NOT NULL,
        password_hash TEXT,
        salt TEXT,
        is_active BOOLEAN NOT NULL DEFAULT TRUE,
        student_id TEXT,
        class_id TEXT,
        xp INTEGER NOT NULL DEFAULT 0,
        weekly_xp INTEGER NOT NULL DEFAULT 0,
        streak INTEGER NOT NULL DEFAULT 0,
        board_theme TEXT NOT NULL DEFAULT 'wood',
        sound_muted BOOLEAN NOT NULL DEFAULT FALSE,
        tts_enabled BOOLEAN NOT NULL DEFAULT TRUE,
        profile_json JSONB,
        updated_at TIMESTAMP NOT NULL DEFAULT NOW()
      );
      ALTER TABLE ssci_users
        ADD COLUMN IF NOT EXISTS session_version INTEGER NOT NULL DEFAULT 1,
        ADD COLUMN IF NOT EXISTS created_at TIMESTAMP NOT NULL DEFAULT NOW();
      CREATE TABLE IF NOT EXISTS ssci_login_attempts (
        key TEXT PRIMARY KEY,
        username TEXT NOT NULL,
        count INTEGER NOT NULL,
        expires_at TIMESTAMPTZ NOT NULL
      );
      CREATE INDEX IF NOT EXISTS ssci_login_attempts_expires_idx
        ON ssci_login_attempts (expires_at);
      CREATE TABLE IF NOT EXISTS ssci_ai_usage_daily (
        usage_key TEXT PRIMARY KEY,
        user_id TEXT NOT NULL,
        usage_date TEXT NOT NULL,
        count INTEGER NOT NULL DEFAULT 0,
        updated_at TIMESTAMP NOT NULL DEFAULT NOW()
      );
      CREATE TABLE IF NOT EXISTS ssci_workspace_state (
        key TEXT PRIMARY KEY,
        payload JSONB NOT NULL,
        updated_at TIMESTAMP NOT NULL DEFAULT NOW()
      );
      CREATE TABLE IF NOT EXISTS ssci_games (
        id TEXT PRIMARY KEY,
        student_id TEXT NOT NULL,
        source TEXT NOT NULL,
        opponent_name TEXT NOT NULL,
        bot_level INTEGER,
        player_color TEXT NOT NULL,
        result TEXT NOT NULL,
        pgn TEXT NOT NULL,
        accuracy_white INTEGER NOT NULL DEFAULT 0,
        accuracy_black INTEGER NOT NULL DEFAULT 0,
        player_accuracy INTEGER NOT NULL DEFAULT 0,
        blunder_count INTEGER NOT NULL DEFAULT 0,
        mistake_count INTEGER NOT NULL DEFAULT 0,
        inaccuracy_count INTEGER NOT NULL DEFAULT 0,
        brilliant_count INTEGER NOT NULL DEFAULT 0,
        best_count INTEGER NOT NULL DEFAULT 0,
        plies_json JSONB NOT NULL,
        created_at TIMESTAMP NOT NULL DEFAULT NOW()
      );
      CREATE TABLE IF NOT EXISTS ssci_srs_cards (
        id TEXT PRIMARY KEY,
        student_id TEXT NOT NULL,
        source_type TEXT NOT NULL,
        source_id TEXT,
        source_label TEXT NOT NULL,
        theme TEXT NOT NULL,
        fen TEXT NOT NULL,
        solution_moves_json JSONB NOT NULL,
        orientation TEXT NOT NULL,
        hint TEXT NOT NULL,
        explanation TEXT NOT NULL,
        stage INTEGER NOT NULL DEFAULT 1,
        clean_streak INTEGER NOT NULL DEFAULT 0,
        status TEXT NOT NULL DEFAULT 'learning',
        next_review_at TIMESTAMP NOT NULL,
        last_reviewed_at TIMESTAMP,
        created_at TIMESTAMP NOT NULL DEFAULT NOW()
      );
      CREATE UNIQUE INDEX IF NOT EXISTS ssci_srs_student_fen_idx
        ON ssci_srs_cards (student_id, fen);
      CREATE TABLE IF NOT EXISTS ssci_vision_sessions (
        id TEXT PRIMARY KEY,
        student_id TEXT NOT NULL,
        mode TEXT NOT NULL,
        duration_sec INTEGER NOT NULL,
        orientation TEXT NOT NULL,
        hide_labels BOOLEAN NOT NULL DEFAULT FALSE,
        score INTEGER NOT NULL DEFAULT 0,
        attempts INTEGER NOT NULL DEFAULT 0,
        accuracy_pct INTEGER NOT NULL DEFAULT 0,
        created_at TIMESTAMP NOT NULL DEFAULT NOW()
      );
      CREATE TABLE IF NOT EXISTS ssci_ai_cache (
        cache_key TEXT PRIMARY KEY,
        context_type TEXT NOT NULL,
        fen TEXT NOT NULL,
        move_uci TEXT NOT NULL,
        response_json JSONB NOT NULL,
        hit_count INTEGER NOT NULL DEFAULT 0,
        created_at TIMESTAMP NOT NULL DEFAULT NOW(),
        last_used_at TIMESTAMP NOT NULL DEFAULT NOW()
      );
      CREATE TABLE IF NOT EXISTS ssci_attendance (
        id TEXT PRIMARY KEY,
        class_id TEXT NOT NULL,
        student_id TEXT NOT NULL,
        session_date TEXT NOT NULL,
        status TEXT NOT NULL,
        spp_deducted INTEGER NOT NULL DEFAULT 0,
        instructor_name TEXT NOT NULL DEFAULT '',
        note TEXT NOT NULL DEFAULT '',
        recorded_by TEXT NOT NULL DEFAULT 'Admin SSCI',
        updated_at TIMESTAMP NOT NULL DEFAULT NOW()
      );
      CREATE UNIQUE INDEX IF NOT EXISTS ssci_attendance_cls_date_stu_idx
        ON ssci_attendance (class_id, session_date, student_id);
      ALTER TABLE ssci_attendance
        ADD COLUMN IF NOT EXISTS instructor_name TEXT NOT NULL DEFAULT '';
      CREATE TABLE IF NOT EXISTS ssci_spp_ledger (
        id TEXT PRIMARY KEY,
        student_id TEXT NOT NULL,
        delta_sessions INTEGER NOT NULL,
        amount_idr INTEGER,
        payment_date TEXT NOT NULL,
        note TEXT NOT NULL DEFAULT '',
        recorded_by TEXT NOT NULL DEFAULT 'Admin SSCI',
        created_at TIMESTAMP NOT NULL DEFAULT NOW()
      );
      CREATE INDEX IF NOT EXISTS ssci_games_student_created_idx
        ON ssci_games (student_id, created_at);
      CREATE INDEX IF NOT EXISTS ssci_vision_student_created_idx
        ON ssci_vision_sessions (student_id, created_at);
      CREATE INDEX IF NOT EXISTS ssci_attendance_student_date_idx
        ON ssci_attendance (student_id, session_date);
      CREATE INDEX IF NOT EXISTS ssci_spp_ledger_student_payment_idx
        ON ssci_spp_ledger (student_id, payment_date);
      CREATE INDEX IF NOT EXISTS ssci_ai_cache_last_used_idx
        ON ssci_ai_cache (last_used_at);
      `);
    });
    globalDb.__ssciPgBootstrapped = true;
    return true;
  } catch (error) {
    // Callers surface StoreUnavailableError; the underlying cause is only visible here.
    logError("DB_BOOTSTRAP_FAILED", error);
    return false;
  }
}
