import crypto from "crypto";
import fs from "fs";
import os from "os";
import path from "path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  SESSION_COOKIE_NAME,
  createSessionToken,
  getMiddlewareSecret,
  verifySessionTokenOffline,
} from "./session-token";

/**
 * The Edge-safe verifier must agree byte for byte with the token format that auth.ts issues
 * with Node's crypto. The Node construction below is the reference.
 */
const SECRET = "test-session-secret-with-at-least-32-chars";
const nowSec = Math.floor(Date.now() / 1000);
const user = {
  id: "usr-1",
  username: "budi@ssci.id",
  name: "Budi",
  role: "student" as const,
  sessionVersion: 1,
};

function nodeReferenceToken(payload: unknown, secret = SECRET): string {
  const encoded = Buffer.from(JSON.stringify(payload)).toString("base64url");
  const sig = crypto.createHmac("sha256", secret).update(encoded).digest("base64url");
  return `${encoded}.${sig}`;
}

describe("verifySessionTokenOffline", () => {
  it("accepts the format issued by the Node signer and returns the claims", async () => {
    const claims = await verifySessionTokenOffline(
      nodeReferenceToken({ user, exp: nowSec + 60 }),
      SECRET,
      nowSec
    );
    expect(claims).toMatchObject({ id: "usr-1", username: "budi@ssci.id", role: "student" });
    expect(claims?.exp).toBe(nowSec + 60);
  });

  it("signs byte-identically to the Node signer", async () => {
    const exp = nowSec + 60;
    expect(await createSessionToken(user, exp, SECRET)).toBe(nodeReferenceToken({ user, exp }));
  });

  it("encodes multibyte UTF-8 exactly like the Node signer", async () => {
    const exp = nowSec + 60;
    const named = { ...user, name: "Şükrü Ñúñez ✓" };
    const token = await createSessionToken(named, exp, SECRET);
    expect(token).toBe(nodeReferenceToken({ user: named, exp }));
    expect(await verifySessionTokenOffline(token, SECRET, nowSec)).toMatchObject({
      id: "usr-1",
      exp,
    });
  });

  it("rejects a tampered payload, a tampered signature and the wrong secret", async () => {
    const token = nodeReferenceToken({ user, exp: nowSec + 60 });
    const [encoded, sig] = token.split(".");

    const adminPayload = Buffer.from(
      JSON.stringify({ user: { ...user, role: "admin" }, exp: nowSec + 60 })
    ).toString("base64url");
    expect(await verifySessionTokenOffline(`${adminPayload}.${sig}`, SECRET, nowSec)).toBeNull();

    const flipped = sig[sig.length - 1] === "A" ? `${sig.slice(0, -1)}B` : `${sig.slice(0, -1)}A`;
    expect(await verifySessionTokenOffline(`${encoded}.${flipped}`, SECRET, nowSec)).toBeNull();

    expect(
      await verifySessionTokenOffline(
        token,
        "another-secret-that-is-also-at-least-32-chars",
        nowSec
      )
    ).toBeNull();
  });

  it("rejects garbage without throwing", async () => {
    const bad = [undefined, "", "abc", "a.b.c", ".sig", "eyJ1c2VyIjoxfQ.", "!!!.***", "e30."];
    for (const token of bad) {
      expect(await verifySessionTokenOffline(token, SECRET, nowSec)).toBeNull();
    }
  });

  it("rejects an expired token and keeps the expiry boundary of the live verifier", async () => {
    const token = (exp: number) => nodeReferenceToken({ user, exp });
    expect(await verifySessionTokenOffline(token(nowSec - 1), SECRET, nowSec)).toBeNull();
    // Same rule as before: `exp < now` is expired, a token that expires right now is still valid.
    expect(await verifySessionTokenOffline(token(nowSec), SECRET, nowSec)).not.toBeNull();
  });

  it("rejects a signed payload that lacks a usable identity or expiry", async () => {
    expect(await verifySessionTokenOffline(nodeReferenceToken({ exp: nowSec + 60 }), SECRET, nowSec)).toBeNull();
    expect(
      await verifySessionTokenOffline(nodeReferenceToken({ user: { id: "usr-1" }, exp: nowSec + 60 }), SECRET, nowSec)
    ).toBeNull();
    expect(await verifySessionTokenOffline(nodeReferenceToken({ user, exp: "soon" }), SECRET, nowSec)).toBeNull();
    expect(await verifySessionTokenOffline(nodeReferenceToken({ user, exp: 0 }), SECRET, nowSec)).toBeNull();
  });
});

describe("getMiddlewareSecret", () => {
  const original = process.env.SESSION_SECRET;

  afterAll(() => {
    if (original === undefined) delete process.env.SESSION_SECRET;
    else process.env.SESSION_SECRET = original;
  });

  it("returns the configured secret, trimmed, only when it is long enough", () => {
    process.env.SESSION_SECRET = `  ${SECRET}  `;
    expect(getMiddlewareSecret()).toBe(SECRET);
    process.env.SESSION_SECRET = "too-short";
    expect(getMiddlewareSecret()).toBeNull();
    delete process.env.SESSION_SECRET;
    expect(getMiddlewareSecret()).toBeNull();
  });
});

describe("interop with auth.ts", () => {
  const originalCwd = process.cwd();
  const originalSecret = process.env.SESSION_SECRET;
  let auth: typeof import("./auth");

  beforeAll(async () => {
    // Must be set before auth.ts is imported; the module reads env lazily but this mirrors login.
    process.env.SESSION_SECRET = SECRET;
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "ssci-session-"));
    process.chdir(tmp);
    auth = await import("./auth");
    process.chdir(originalCwd);
    fs.rmSync(tmp, { recursive: true, force: true });
  });

  afterAll(() => {
    process.chdir(originalCwd);
    if (originalSecret === undefined) delete process.env.SESSION_SECRET;
    else process.env.SESSION_SECRET = originalSecret;
  });

  it("verifies a token issued by signSessionToken without touching the store", async () => {
    const { token } = auth.signSessionToken({ ...user, role: "admin" }, true);
    expect(await verifySessionTokenOffline(token, SECRET)).toMatchObject({ id: "usr-1", role: "admin" });
  });

  it("exposes the one cookie name that auth.ts also exports", () => {
    expect(auth.SESSION_COOKIE_NAME).toBe(SESSION_COOKIE_NAME);
  });
});
