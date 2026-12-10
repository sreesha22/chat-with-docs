import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["tests/**/*.test.ts"],
    testTimeout: 20000,
    hookTimeout: 20000,
    // Retries wait 1 ms in tests instead of seconds.
    env: { GEMINI_RETRY_BASE_MS: "1" },
  },
});
