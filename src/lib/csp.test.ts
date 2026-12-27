import { describe, expect, it } from "vitest";
import { buildContentSecurityPolicy } from "./csp";

describe("buildContentSecurityPolicy", () => {
  it("puts the request nonce on script-src and omits unsafe-inline", () => {
    const csp = buildContentSecurityPolicy("abc123", true);
    expect(csp).toContain("script-src 'self' 'nonce-abc123'");
    expect(csp).not.toMatch(/script-src[^;]*'unsafe-inline'/);
    expect(csp).toContain("'wasm-unsafe-eval'");
    expect(csp).toContain("worker-src 'self' blob:");
    expect(csp).toContain("https://www.youtube-nocookie.com");
    expect(csp).toContain("https://player.vimeo.com");
  });

  it("keeps unsafe-eval only outside production so Next.js refresh still works", () => {
    expect(buildContentSecurityPolicy("n", false)).toContain("'unsafe-eval'");
    expect(buildContentSecurityPolicy("n", true)).not.toContain("'unsafe-eval'");
  });
});
