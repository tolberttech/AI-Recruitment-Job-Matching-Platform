import path from "node:path";
import { defineConfig } from "vitest/config";

const alias = { "@": path.resolve(import.meta.dirname, "src") };
export default defineConfig({
  test: {
    projects: [
      { resolve: { alias }, test: { name: "unit", include: ["tests/unit/**/*.test.ts"] } },
      {
        resolve: { alias },
        // One shared database, so files run in sequence.
        test: { name: "integration", include: ["tests/integration/**/*.test.ts"], globalSetup: "tests/integration/global.ts", setupFiles: "tests/integration/setup.ts", fileParallelism: false, testTimeout: 30_000 },
      },
    ],
  },
});
