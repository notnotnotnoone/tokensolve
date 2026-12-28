import { defineConfig } from "vitest/config";

export default defineConfig({
  test: { include: ["backend/**/*.test.ts"], environment: "node", testTimeout: 20_000, maxWorkers: 2 },
});
