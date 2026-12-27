import fs from "fs";
import path from "path";
import { drizzle, type PostgresJsDatabase } from "drizzle-orm/postgres-js";
import { migrate } from "drizzle-orm/postgres-js/migrator";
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

function migrationsFolder(): string {
  return path.join(process.cwd(), "drizzle");
}

async function bootstrapPostgresTables(): Promise<boolean> {
  try {
    const db = getDb();
    const sql = globalDb.__ssciPgClient;
    if (!db || !sql) return false;
    if (!fs.existsSync(path.join(migrationsFolder(), "meta", "_journal.json"))) {
      throw new Error("Folder migrasi drizzle tidak ditemukan.");
    }
    await sql`SELECT pg_advisory_lock(91204, 1)`;
    try {
      await migrate(db, { migrationsFolder: migrationsFolder() });
    } finally {
      await sql`SELECT pg_advisory_unlock(91204, 1)`;
    }
    globalDb.__ssciPgBootstrapped = true;
    return true;
  } catch (error) {
    // Callers surface StoreUnavailableError; the underlying cause is only visible here.
    logError("DB_BOOTSTRAP_FAILED", error);
    return false;
  }
}
