CREATE TABLE IF NOT EXISTS "ssci_ai_cache" (
	"cache_key" text PRIMARY KEY NOT NULL,
	"context_type" text NOT NULL,
	"fen" text NOT NULL,
	"move_uci" text NOT NULL,
	"response_json" jsonb NOT NULL,
	"hit_count" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"last_used_at" timestamp with time zone DEFAULT now() NOT NULL,
	"expires_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "ssci_ai_usage_daily" (
	"usage_key" text PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"usage_date" text NOT NULL,
	"count" integer DEFAULT 0 NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "ssci_attendance" (
	"id" text PRIMARY KEY NOT NULL,
	"class_id" text NOT NULL,
	"student_id" text NOT NULL,
	"session_date" text NOT NULL,
	"status" text NOT NULL,
	"spp_deducted" integer DEFAULT 0 NOT NULL,
	"instructor_name" text DEFAULT '' NOT NULL,
	"note" text DEFAULT '' NOT NULL,
	"recorded_by" text DEFAULT 'Admin SSCI' NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"voided_at" timestamp with time zone,
	"voided_by" text
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "ssci_games" (
	"id" text PRIMARY KEY NOT NULL,
	"student_id" text NOT NULL,
	"source" text NOT NULL,
	"opponent_name" text NOT NULL,
	"bot_level" integer,
	"player_color" text NOT NULL,
	"result" text NOT NULL,
	"pgn" text NOT NULL,
	"accuracy_white" integer DEFAULT 0 NOT NULL,
	"accuracy_black" integer DEFAULT 0 NOT NULL,
	"player_accuracy" integer DEFAULT 0 NOT NULL,
	"blunder_count" integer DEFAULT 0 NOT NULL,
	"mistake_count" integer DEFAULT 0 NOT NULL,
	"inaccuracy_count" integer DEFAULT 0 NOT NULL,
	"brilliant_count" integer DEFAULT 0 NOT NULL,
	"best_count" integer DEFAULT 0 NOT NULL,
	"plies_json" jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "ssci_login_attempts" (
	"key" text PRIMARY KEY NOT NULL,
	"username" text NOT NULL,
	"count" integer NOT NULL,
	"expires_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "ssci_spp_ledger" (
	"id" text PRIMARY KEY NOT NULL,
	"student_id" text NOT NULL,
	"delta_sessions" integer NOT NULL,
	"amount_idr" integer,
	"payment_date" text NOT NULL,
	"note" text DEFAULT '' NOT NULL,
	"recorded_by" text DEFAULT 'Admin SSCI' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"voided_at" timestamp with time zone,
	"voided_by" text
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "ssci_srs_cards" (
	"id" text PRIMARY KEY NOT NULL,
	"student_id" text NOT NULL,
	"source_type" text NOT NULL,
	"source_id" text,
	"source_label" text NOT NULL,
	"theme" text NOT NULL,
	"fen" text NOT NULL,
	"solution_moves_json" jsonb NOT NULL,
	"orientation" text NOT NULL,
	"hint" text NOT NULL,
	"explanation" text NOT NULL,
	"stage" integer DEFAULT 1 NOT NULL,
	"clean_streak" integer DEFAULT 0 NOT NULL,
	"status" text DEFAULT 'learning' NOT NULL,
	"next_review_at" timestamp with time zone NOT NULL,
	"last_reviewed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "ssci_users" (
	"id" text PRIMARY KEY NOT NULL,
	"username" text NOT NULL,
	"full_name" text NOT NULL,
	"role" text NOT NULL,
	"password_hash" text,
	"salt" text,
	"is_active" boolean DEFAULT true NOT NULL,
	"student_id" text,
	"class_id" text,
	"xp" integer DEFAULT 0 NOT NULL,
	"weekly_xp" integer DEFAULT 0 NOT NULL,
	"streak" integer DEFAULT 0 NOT NULL,
	"board_theme" text DEFAULT 'wood' NOT NULL,
	"sound_muted" boolean DEFAULT false NOT NULL,
	"tts_enabled" boolean DEFAULT true NOT NULL,
	"profile_json" jsonb,
	"session_version" integer DEFAULT 1 NOT NULL,
	"report_token_version" integer DEFAULT 1 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "ssci_users_username_unique" UNIQUE("username")
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "ssci_vision_sessions" (
	"id" text PRIMARY KEY NOT NULL,
	"student_id" text NOT NULL,
	"mode" text NOT NULL,
	"duration_sec" integer NOT NULL,
	"orientation" text NOT NULL,
	"hide_labels" boolean DEFAULT false NOT NULL,
	"score" integer DEFAULT 0 NOT NULL,
	"attempts" integer DEFAULT 0 NOT NULL,
	"accuracy_pct" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "ssci_workspace_state" (
	"key" text PRIMARY KEY NOT NULL,
	"payload" jsonb NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "ssci_ai_cache_last_used_idx" ON "ssci_ai_cache" USING btree ("last_used_at");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "ssci_ai_cache_expires_idx" ON "ssci_ai_cache" USING btree ("expires_at");
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "ssci_attendance_cls_date_stu_idx" ON "ssci_attendance" USING btree ("class_id","session_date","student_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "ssci_attendance_student_date_idx" ON "ssci_attendance" USING btree ("student_id","session_date");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "ssci_games_student_created_idx" ON "ssci_games" USING btree ("student_id","created_at");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "ssci_login_attempts_expires_idx" ON "ssci_login_attempts" USING btree ("expires_at");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "ssci_spp_ledger_student_payment_idx" ON "ssci_spp_ledger" USING btree ("student_id","payment_date");
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "ssci_srs_student_fen_idx" ON "ssci_srs_cards" USING btree ("student_id","fen");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "ssci_vision_student_created_idx" ON "ssci_vision_sessions" USING btree ("student_id","created_at");
--> statement-breakpoint
ALTER TABLE "ssci_users" ADD COLUMN IF NOT EXISTS "session_version" integer DEFAULT 1 NOT NULL;
--> statement-breakpoint
ALTER TABLE "ssci_users" ADD COLUMN IF NOT EXISTS "created_at" timestamp with time zone DEFAULT now() NOT NULL;
--> statement-breakpoint
ALTER TABLE "ssci_users" ADD COLUMN IF NOT EXISTS "report_token_version" integer DEFAULT 1 NOT NULL;
--> statement-breakpoint
ALTER TABLE "ssci_attendance" ADD COLUMN IF NOT EXISTS "instructor_name" text DEFAULT '' NOT NULL;
--> statement-breakpoint
ALTER TABLE "ssci_attendance" ADD COLUMN IF NOT EXISTS "voided_at" timestamp with time zone;
--> statement-breakpoint
ALTER TABLE "ssci_attendance" ADD COLUMN IF NOT EXISTS "voided_by" text;
--> statement-breakpoint
ALTER TABLE "ssci_spp_ledger" ADD COLUMN IF NOT EXISTS "voided_at" timestamp with time zone;
--> statement-breakpoint
ALTER TABLE "ssci_spp_ledger" ADD COLUMN IF NOT EXISTS "voided_by" text;
--> statement-breakpoint
ALTER TABLE "ssci_ai_cache" ADD COLUMN IF NOT EXISTS "expires_at" timestamp with time zone;
--> statement-breakpoint
UPDATE "ssci_ai_cache" SET "expires_at" = COALESCE("created_at", now()) + interval '30 days' WHERE "expires_at" IS NULL;
--> statement-breakpoint
ALTER TABLE "ssci_ai_cache" ALTER COLUMN "expires_at" SET NOT NULL;
--> statement-breakpoint
DO $$
DECLARE
  rec record;
BEGIN
  FOR rec IN
    SELECT * FROM (VALUES
      ('ssci_users', 'created_at'),
      ('ssci_users', 'updated_at'),
      ('ssci_ai_usage_daily', 'updated_at'),
      ('ssci_workspace_state', 'updated_at'),
      ('ssci_games', 'created_at'),
      ('ssci_srs_cards', 'next_review_at'),
      ('ssci_srs_cards', 'last_reviewed_at'),
      ('ssci_srs_cards', 'created_at'),
      ('ssci_vision_sessions', 'created_at'),
      ('ssci_ai_cache', 'created_at'),
      ('ssci_ai_cache', 'last_used_at'),
      ('ssci_ai_cache', 'expires_at'),
      ('ssci_attendance', 'updated_at'),
      ('ssci_attendance', 'voided_at'),
      ('ssci_spp_ledger', 'created_at'),
      ('ssci_spp_ledger', 'voided_at')
    ) AS t(table_name, column_name)
  LOOP
    IF EXISTS (
      SELECT 1
      FROM information_schema.columns
      WHERE table_schema = 'public'
        AND table_name = rec.table_name
        AND column_name = rec.column_name
        AND data_type = 'timestamp without time zone'
    ) THEN
      EXECUTE format(
        'ALTER TABLE %I ALTER COLUMN %I TYPE timestamptz USING %I AT TIME ZONE %L',
        rec.table_name,
        rec.column_name,
        rec.column_name,
        'UTC'
      );
    END IF;
  END LOOP;
END $$;
