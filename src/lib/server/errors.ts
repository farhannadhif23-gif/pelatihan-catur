import { NextResponse } from "next/server";

export type LogContext = Record<string, unknown>;

function serialize(code: string, error: unknown, context: LogContext): string {
  return JSON.stringify({
    code,
    message: error instanceof Error ? error.message : String(error ?? ""),
    ...context,
  });
}

function stackOf(error: unknown): string | undefined {
  return error instanceof Error ? error.stack : undefined;
}

/**
 * Log a server-side failure under a stable UPPER_SNAKE code.
 * Never pass request bodies, passwords, tokens or cookies as context.
 */
export function logError(code: string, error: unknown, context: LogContext = {}): void {
  const stack = stackOf(error);
  if (stack) console.error(serialize(code, error, context), stack);
  else console.error(serialize(code, error, context));
}

/** Log an expected, recoverable condition (bad token, best-effort cleanup) without alarm noise. */
export function logWarn(code: string, error: unknown, context: LogContext = {}): void {
  console.warn(serialize(code, error, context));
}

function hasCode(error: unknown, code: string): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    (error as { code?: unknown }).code === code
  );
}

/** True when the thrown error means the configured store could not be reached (fail-closed path). */
export function isStoreUnavailable(error: unknown): boolean {
  return hasCode(error, "DB_UNAVAILABLE");
}

/**
 * Convert a thrown error into a safe JSON response: 503 + code when the storage layer is
 * unavailable, otherwise the caller's generic 500 message. The cause is logged, never leaked.
 */
export function apiErrorResponse(
  error: unknown,
  route: string,
  fallbackMessage: string
): NextResponse {
  if (isStoreUnavailable(error)) {
    logError("DB_UNAVAILABLE", error, { route });
    return NextResponse.json(
      {
        error: "Penyimpanan data sedang tidak tersedia. Coba lagi beberapa saat.",
        code: "DB_UNAVAILABLE",
      },
      { status: 503 }
    );
  }
  logError("REQUEST_FAILED", error, { route });
  return NextResponse.json({ error: fallbackMessage }, { status: 500 });
}
