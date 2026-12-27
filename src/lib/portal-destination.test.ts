import { describe, expect, it } from "vitest";
import { portalDestination } from "./portal-destination";

describe("portalDestination", () => {
  it("keeps /learn and its whitelisted query parameters", () => {
    expect(portalDestination("/learn?tab=puzzles&lesson=les-1", "student")).toBe(
      "/learn?tab=puzzles&lesson=les-1"
    );
  });

  it("drops query parameters with unexpected characters", () => {
    expect(portalDestination("/learn?tab=<script>", "student")).toBe("/learn");
  });

  it("sends staff to /admin and /coach, students back to /learn", () => {
    expect(portalDestination("/admin", "admin")).toBe("/admin");
    expect(portalDestination("/coach", "admin")).toBe("/coach");
    expect(portalDestination("/admin", "student")).toBe("/learn");
    expect(portalDestination("/coach", "student")).toBe("/learn");
  });

  it("refuses anything that is not an internal allow-listed path", () => {
    expect(portalDestination("https://evil.example", "admin")).toBe("/admin");
    expect(portalDestination("//evil.example", "admin")).toBe("/admin");
    expect(portalDestination("/login", "student")).toBe("/learn");
  });

  it("falls back to the role's home when nothing is given", () => {
    expect(portalDestination(undefined, "admin")).toBe("/admin");
    expect(portalDestination(null, "student")).toBe("/learn");
  });
});
