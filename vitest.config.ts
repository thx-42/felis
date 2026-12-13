import { configDefaults, defineConfig } from "vitest/config";

const exclude = [...configDefaults.exclude, "**/.worktrees/**"];

// Better Auth counts attempts per IP in process memory. These suites
// exercise login from the same address, including secondary accounts.
const accountTests = [
  "apps/server/src/auth/**/*.test.{ts,tsx}",
  "apps/server/src/api/{machine*,projects}.test.ts",
  "apps/server/src/computers/terminal-route.test.ts",
  "apps/server/src/safe/**/*.test.ts",
];

export default defineConfig({
  test: {
    maxWorkers: 2,
    // Reuse imports within each project. Run projects in
    // separate batches so workers do not restart on every project switch.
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
          sequence: { groupOrder: 1 },
          include: ["apps/web/**/*.test.{ts,tsx}"],
          setupFiles: ["apps/web/src/i18n/test-setup.ts"],
        },
      },
      {
        extends: true,
        test: {
          name: "node",
          include: ["**/*.test.{ts,tsx}"],
          exclude: [...exclude, "apps/web/**", ...accountTests],
        },
      },
      {
        extends: true,
        test: {
          name: "accounts",
          sequence: { groupOrder: 2 },
          isolate: true,
          include: accountTests,
        },
      },
    ],
  },
});
