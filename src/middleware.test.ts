import { NextRequest } from "next/server";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { SESSION_COOKIE_NAME, createSessionToken } from "@/lib/session-token";
import { middleware } from "./middleware";

const SECRET = "middleware-test-secret-0123456789abcdef";
const nowSec = () => Math.floor(Date.now() / 1000);
const user = (role: "admin" | "student") => ({
  id: "usr-1",
  username: "budi@ssci.id",
  name: "Budi",
  role,
  sessionVersion: 1,
});

function landingRequest(cookie?: string): NextRequest {
  return new NextRequest(
    "http://localhost:3000/",
    cookie ? { headers: { cookie: `${SESSION_COOKIE_NAME}=${cookie}` } } : undefined
  );
}

describe("middleware on the landing page", () => {
  const original = process.env.SESSION_SECRET;

  beforeAll(() => {
    process.env.SESSION_SECRET = SECRET;
  });

  afterAll(() => {
    if (original === undefined) delete process.env.SESSION_SECRET;
    else process.env.SESSION_SECRET = original;
  });

  it("redirects a signed-in admin to /admin and everyone else to /learn", async () => {
    const admin = await middleware(
      landingRequest(await createSessionToken(user("admin"), nowSec() + 60, SECRET))
    );
    expect(admin?.status).toBe(307);
    expect(admin?.headers.get("location")).toBe("http://localhost:3000/admin");

    const student = await middleware(
      landingRequest(await createSessionToken(user("student"), nowSec() + 60, SECRET))
    );
    expect(student?.headers.get("location")).toBe("http://localhost:3000/learn");
  });

  it("lets anonymous, tampered and expired requests reach the landing page", async () => {
    const anonymous = await middleware(landingRequest());
    expect(anonymous?.status).toBe(200);
    expect(anonymous?.headers.get("location")).toBeNull();

    const token = await createSessionToken(user("admin"), nowSec() + 60, SECRET);
    const tampered = await middleware(landingRequest(`${token.slice(0, -2)}xx`));
    expect(tampered?.headers.get("location")).toBeNull();

    const expired = await middleware(
      landingRequest(await createSessionToken(user("admin"), nowSec() - 1, SECRET))
    );
    expect(expired?.headers.get("location")).toBeNull();
  });

  it("ignores paths other than the landing page", async () => {
    const other = await middleware(new NextRequest("http://localhost:3000/learn"));
    expect(other?.headers.get("location")).toBeNull();
  });

  it("sets a nonce CSP on HTML responses without unsafe-inline scripts", async () => {
    const res = await middleware(new NextRequest("http://localhost:3000/learn"));
    const csp = res?.headers.get("content-security-policy") ?? "";
    expect(csp).toMatch(/script-src 'self' 'nonce-[^']+'/);
    expect(csp).not.toMatch(/script-src[^;]*'unsafe-inline'/);
  });

  it("does not redirect when no shared secret is configured", async () => {
    delete process.env.SESSION_SECRET;
    const token = await createSessionToken(user("admin"), nowSec() + 60, SECRET);
    const res = await middleware(landingRequest(token));
    expect(res?.headers.get("location")).toBeNull();
  });
});
