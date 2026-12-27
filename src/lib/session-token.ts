import type { SessionUser } from "@/lib/auth";

/**
 * Session token primitives without Node APIs, so Next.js middleware (Edge runtime) and the
 * server share one verifier. They prove two things only: the token was signed with our secret
 * and it has not expired. The claims stay untrusted until `verifySessionToken` live-checks the
 * account (active status, sessionVersion) against the store.
 */

export const SESSION_COOKIE_NAME = "ssci_session";

export interface OfflineSession {
  id: string;
  username: string;
  role: string;
  sessionVersion: number;
  exp: number;
}

const hmacKeys = new Map<string, Promise<CryptoKey>>();

function hmacKey(secret: string): Promise<CryptoKey> {
  let key = hmacKeys.get(secret);
  if (!key) {
    key = crypto.subtle.importKey(
      "raw",
      new TextEncoder().encode(secret),
      { name: "HMAC", hash: "SHA-256" },
      false,
      ["sign"]
    );
    // A failed import must not poison the cache for the lifetime of the process.
    key.catch(() => hmacKeys.delete(secret));
    hmacKeys.set(secret, key);
  }
  return key;
}

function bytesToBase64Url(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function base64UrlToBytes(value: string): Uint8Array {
  const binary = atob(value.replace(/-/g, "+").replace(/_/g, "/"));
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

async function signatureOf(encoded: string, secret: string): Promise<string> {
  const digest = await crypto.subtle.sign(
    "HMAC",
    await hmacKey(secret),
    new TextEncoder().encode(encoded)
  );
  return bytesToBase64Url(new Uint8Array(digest));
}

/** String comparison that does not stop at the first differing character. */
function timingSafeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

export async function createSessionToken(
  user: SessionUser,
  exp: number,
  secret: string
): Promise<string> {
  const encoded = bytesToBase64Url(new TextEncoder().encode(JSON.stringify({ user, exp })));
  return `${encoded}.${await signatureOf(encoded, secret)}`;
}

/**
 * Signature + expiry check for a session token, with no store access.
 * Returns the signed claims (still to be live-checked by the caller) or null.
 */
export async function verifySessionTokenOffline(
  token: string | undefined,
  secret: string,
  nowSec: number = Math.floor(Date.now() / 1000)
): Promise<OfflineSession | null> {
  if (!token) return null;
  const dot = token.indexOf(".");
  if (dot <= 0 || dot === token.length - 1) return null;
  const encoded = token.slice(0, dot);
  if (!timingSafeEqual(token.slice(dot + 1), await signatureOf(encoded, secret))) return null;

  try {
    const payload = JSON.parse(new TextDecoder().decode(base64UrlToBytes(encoded))) as {
      user?: Partial<SessionUser>;
      exp?: unknown;
    };
    if (typeof payload.exp !== "number" || !payload.exp || payload.exp < nowSec) return null;
    const { user } = payload;
    if (!user?.username || !user?.id) return null;
    return {
      id: user.id,
      username: user.username,
      role: typeof user.role === "string" ? user.role : "",
      sessionVersion: typeof user.sessionVersion === "number" ? user.sessionVersion : 1,
      exp: payload.exp,
    };
  } catch {
    // Not base64url/JSON, so not one of our tokens: the same answer as a bad signature.
    return null;
  }
}

/**
 * The session secret as middleware sees it. Null when it is not configured: Edge and Node do
 * not share the development fallback, so there is nothing to verify against.
 */
export function getMiddlewareSecret(): string | null {
  const configured = process.env.SESSION_SECRET?.trim();
  return configured && configured.length >= 32 ? configured : null;
}
