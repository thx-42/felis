import { availableParallelism } from "node:os";
import { configDefaults, defineConfig } from "vitest/config";

const exclude = [
  ...configDefaults.exclude,
  "**/.worktrees/**",
  "apps/mobile/**",
  "apps/relay/**",
];

export default defineConfig({
  test: {
    pool: "threads",
    // Bounded to 4 workers (serial.ts ensures only one heavy suite runs at a time).
    maxWorkers: Math.min(4, availableParallelism()),
    // Reuse imports within each project.
    isolate: false,
    unstubGlobals: true,
    unstubEnvs: true,
    restoreMocks: true,
    // A shared CI runner is several times slower than a laptop.
    testTimeout: 20_000,
    exclude,
    projects: [
      {
        extends: true,
        test: {
          name: "web",
          include: ["apps/web/**/*.test.{ts,tsx}"],
          setupFiles: ["apps/web/src/i18n/test-setup.ts"],
        },
      },
      {
        extends: true,
        test: {
          name: "node",
          include: ["**/*.test.{ts,tsx}"],
          exclude: [...exclude, "apps/web/**"],
        },
      },
    ],
  },
});
