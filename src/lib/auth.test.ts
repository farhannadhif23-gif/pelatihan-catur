import fs from "fs";
import os from "os";
import path from "path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

/**
 * Characterization tests for the account primitives. auth.ts reads the local roster relative to
 * process.cwd() at import time, so the module is loaded from an empty temp directory.
 */
const originalCwd = process.cwd();
let auth: typeof import("./auth");

beforeAll(async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "ssci-auth-"));
  process.chdir(tmp);
  auth = await import("./auth");
  process.chdir(originalCwd);
  fs.rmSync(tmp, { recursive: true, force: true });
});

afterAll(() => {
  process.chdir(originalCwd);
});

describe("password hashing", () => {
  it("verifies the original password and rejects another", () => {
    const { salt, hash } = auth.hashPassword("rahasia-kuat");
    expect(auth.verifyPassword("rahasia-kuat", salt, hash)).toBe(true);
    expect(auth.verifyPassword("rahasia-salah", salt, hash)).toBe(false);
  });

  it("is deterministic for the same salt and differs across salts", () => {
    const first = auth.hashPassword("sama");
    const again = auth.hashPassword("sama", first.salt);
    const other = auth.hashPassword("sama");
    expect(again.hash).toBe(first.hash);
    expect(other.hash).not.toBe(first.hash);
  });

  it("rejects a malformed stored hash instead of throwing", () => {
    expect(auth.verifyPassword("x", "ab", "not-hex")).toBe(false);
  });
});

describe("account username rules", () => {
  it("accepts local-part@ssci.id and canonicalizes case", () => {
    expect(auth.isValidSsciUsername("budi.santoso@ssci.id")).toBe(true);
    expect(auth.isValidSsciUsername("  Budi_01@SSCI.id ")).toBe(true);
  });

  it("rejects other domains and too-short local parts", () => {
    expect(auth.isValidSsciUsername("budi@gmail.com")).toBe(false);
    expect(auth.isValidSsciUsername("ab@ssci.id")).toBe(false);
    expect(auth.isValidSsciUsername("budi@ssci.id.extra")).toBe(false);
  });
});

describe("report share token", () => {
  it("round-trips the student id", () => {
    expect(auth.verifyReportShareToken(auth.signReportShareToken("stu-1"))).toBe("stu-1");
  });

  it("rejects a tampered signature", () => {
    const [encoded, sig] = auth.signReportShareToken("stu-1").split(".");
    const flipped = sig[0] === "A" ? `B${sig.slice(1)}` : `A${sig.slice(1)}`;
    expect(auth.verifyReportShareToken(`${encoded}.${flipped}`)).toBeNull();
  });

  it("rejects an expired token and garbage", () => {
    expect(auth.verifyReportShareToken(auth.signReportShareToken("stu-1", -1))).toBeNull();
    expect(auth.verifyReportShareToken("bukan-token")).toBeNull();
    expect(auth.verifyReportShareToken("")).toBeNull();
  });

  it("embeds a token version so a revoked link can be rejected", () => {
    const token = auth.signReportShareToken("stu-1", 30, 3);
    expect(auth.readReportShareToken(token)).toEqual({ studentId: "stu-1", version: 3 });
    expect(auth.verifyReportShareToken(token)).toBe("stu-1");
  });
});

describe("session token", () => {
  const user = {
    id: "usr-1",
    username: "budi@ssci.id",
    name: "Budi",
    role: "student" as const,
    sessionVersion: 1,
  };

  it("issues a signed token whose lifetime follows the remember-me choice", () => {
    const short = auth.signSessionToken(user, false);
    const remembered = auth.signSessionToken(user, true);
    expect(short.token.split(".")).toHaveLength(2);
    expect(short.maxAge).toBe(24 * 60 * 60);
    expect(remembered.maxAge).toBe(30 * 24 * 60 * 60);
  });

  it("rejects garbage and tampered tokens", async () => {
    expect(await auth.verifySessionToken("abc")).toBeNull();
    expect(await auth.verifySessionToken(undefined)).toBeNull();
    const [encoded, sig] = auth.signSessionToken(user, true).token.split(".");
    const flipped = sig[sig.length - 1] === "A" ? `${sig.slice(0, -1)}B` : `${sig.slice(0, -1)}A`;
    expect(await auth.verifySessionToken(`${encoded}.${flipped}`)).toBeNull();
  });
});
