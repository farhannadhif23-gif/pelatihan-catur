import fs from "fs";
import os from "os";
import path from "path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const originalCwd = process.cwd();
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "ssci-auth-timing-"));
let auth: typeof import("./auth");

beforeAll(async () => {
  process.chdir(tmp);
  auth = await import("./auth");
});

afterAll(() => {
  process.chdir(originalCwd);
  fs.rmSync(tmp, { recursive: true, force: true });
});

describe("missing-account login still runs scrypt", () => {
  it("spends similar time on an unknown username and a wrong password", async () => {
    const created = await auth.createAccountByAdmin({
      username: "budi@ssci.id",
      name: "Budi",
      password: "rahasia-kuat",
      role: "student",
      studentId: "stu-1",
    });
    expect(created.ok).toBe(true);

    const time = async (username: string) => {
      const started = performance.now();
      const result = await auth.authenticateUser(username, "password-salah");
      expect(result).toEqual({ error: "invalid" });
      return performance.now() - started;
    };

    const median = async (username: string) => {
      const samples: number[] = [];
      for (let i = 0; i < 5; i++) samples.push(await time(username));
      samples.sort((a, b) => a - b);
      return samples[2]!;
    };

    await time("budi@ssci.id");
    await time("tidak-ada@ssci.id");
    const known = await median("budi@ssci.id");
    const missing = await median("tidak-ada@ssci.id");
    // Missing accounts must still pay scrypt; a skipped hash would finish in ~1 ms.
    expect(missing).toBeGreaterThan(known * 0.5);
    expect(Math.abs(known - missing)).toBeLessThan(20);
  });
});
