import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { StoreUnavailableError } from "@/lib/db/client";
import { apiErrorResponse, isStoreUnavailable, logError } from "./errors";

describe("isStoreUnavailable", () => {
  it("recognises the storage outage by its stable code, whatever the class", () => {
    expect(isStoreUnavailable(new StoreUnavailableError())).toBe(true);
    expect(isStoreUnavailable({ code: "DB_UNAVAILABLE" })).toBe(true);
  });

  it("does not mistake other failures for a storage outage", () => {
    expect(isStoreUnavailable(new Error("ECONNREFUSED"))).toBe(false);
    expect(isStoreUnavailable({ code: "SRS_CARD_LIMIT_REACHED" })).toBe(false);
    expect(isStoreUnavailable({ code: "DB_UNAVAILABLE_EXTRA" })).toBe(false);
    expect(isStoreUnavailable(null)).toBe(false);
    expect(isStoreUnavailable("DB_UNAVAILABLE")).toBe(false);
    expect(isStoreUnavailable(undefined)).toBe(false);
  });
});

describe("apiErrorResponse", () => {
  beforeEach(() => {
    // The mapping deliberately logs the cause; keep the test output pristine.
    vi.spyOn(console, "error").mockImplementation(() => {});
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("maps a storage outage to 503 with the DB_UNAVAILABLE code", async () => {
    const res = apiErrorResponse(new StoreUnavailableError(), "/api/spp", "Gagal menyimpan.");
    expect(res.status).toBe(503);
    expect(await res.json()).toMatchObject({ code: "DB_UNAVAILABLE" });
  });

  it("maps any other error to 500 with only the safe fallback message", async () => {
    const res = apiErrorResponse(
      new Error("ECONNREFUSED secret-internal-host"),
      "/api/spp",
      "Gagal menyimpan."
    );
    expect(res.status).toBe(500);
    expect(await res.json()).toEqual({ error: "Gagal menyimpan." });
  });
});

describe("logError", () => {
  it("logs one structured line carrying the code, message and route", () => {
    const lines: string[] = [];
    const spy = vi.spyOn(console, "error").mockImplementation((...args: unknown[]) => {
      lines.push(String(args[0]));
    });
    logError("STORE_WRITE_FAILED", new Error("disk full"), { route: "/api/spp" });
    spy.mockRestore();

    expect(lines).toHaveLength(1);
    expect(JSON.parse(lines[0])).toMatchObject({
      code: "STORE_WRITE_FAILED",
      message: "disk full",
      route: "/api/spp",
    });
  });

  it("serializes non-Error values without throwing", () => {
    const lines: string[] = [];
    const spy = vi.spyOn(console, "error").mockImplementation((...args: unknown[]) => {
      lines.push(String(args[0]));
    });
    logError("ODD_VALUE", "plain string");
    spy.mockRestore();

    expect(JSON.parse(lines[0])).toMatchObject({ code: "ODD_VALUE", message: "plain string" });
  });
});
