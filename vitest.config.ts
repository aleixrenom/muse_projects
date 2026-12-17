import { defineConfig } from "vitest/config";

/**
 * Unit tests for pure logic only — no UI or snapshot tests (look and
 * feel are judged on the Vercel preview). Tests live next to the code
 * they cover: `src/apps/<app>/*.test.ts` per mini-app, plus shared and
 * `api/` logic where it lives. They run in Node; nothing here needs a
 * DOM, and keeping it that way keeps the suite fast.
 */
export default defineConfig({
  test: {
    environment: "node",
    include: ["src/**/*.test.ts", "api/**/*.test.ts"],
  },
});
