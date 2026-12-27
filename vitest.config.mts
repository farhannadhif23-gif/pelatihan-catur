import path from "path";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: {
    alias: { "@": path.resolve(import.meta.dirname, "src") },
  },
  test: {
    environment: "node",
    include: ["src/**/*.test.{ts,tsx}"],
    // The fail-closed tests really attempt a PostgreSQL contact that is blocked, which can take
    // several seconds and misses the 5s default on a loaded machine (flaky, not a regression).
    testTimeout: 15_000,
  },
});
