import { defineConfig } from "vitest/config";

const TEST_ACCESS_TOKEN_SECRET = "test-access-token-secret-0123456789abcdef";
const TEST_REFRESH_TOKEN_SECRET = "test-refresh-token-secret-0123456789abcdef";

export default defineConfig({
  test: {
    environment: "node",
    include: ["tests/**/*.test.ts"],
    restoreMocks: true,
    fileParallelism: false,
    setupFiles: ["tests/setup/test-env.ts"],
    globalSetup: ["tests/setup/global-setup.ts"],
    env: {
      NODE_ENV: "test",
      AUTH_ACCESS_TOKEN_SECRET: TEST_ACCESS_TOKEN_SECRET,
      AUTH_REFRESH_TOKEN_SECRET: TEST_REFRESH_TOKEN_SECRET,
      AUTH_ACCESS_TOKEN_TTL: "15m",
    },
  },
});
