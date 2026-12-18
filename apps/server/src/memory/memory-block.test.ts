import { expect, test } from "vitest";
import { budgets, injected, line, tokensOf } from "./memory-block.ts";
import type { MemoryRow } from "./memory-store.ts";

function memory(index: number): MemoryRow {
  const at = new Date(Date.UTC(2026, 11, 1, 0, index));
  return {
    id: `01JFMEMORY${String(index).padStart(16, "0")}`,
    workspaceId: "ws",
    ownerMemberId: "moka",
    type: "inferred",
    confidence: "likely",
    pinned: false,
    text: "Aime le thé",
    aboutUserId: null,
    travels: false,
    authorMemberId: "moka",
    sourceThreadId: null,
    roomId: null,
    sourceMessageId: null,
    platform: null,
    platformOnly: false,
    createdAt: at,
    updatedAt: at,
    expiresAt: null,
  };
}

test("the memories kept fit the budget once written as prompt lines", () => {
  const rows = Array.from({ length: 100 }, (_, index) => memory(index));
  const { kept, used } = injected(rows, budgets.own, new Date(), "fr");
  const written = kept.map((row) => `${line(row, "fr")}\n`).join("");
  expect(kept.length).toBeGreaterThan(0);
  expect(kept.length).toBeLessThan(rows.length);
  expect(tokensOf(written)).toBeLessThanOrEqual(budgets.own);
  expect(used).toBeLessThanOrEqual(budgets.own);
});

test("memory lines show platform origin and platform-only restriction", () => {
  const onlyDiscord = {
    ...memory(1),
    platform: "discord" as const,
    platformOnly: true,
  };
  const fromDiscord = {
    ...memory(2),
    platform: "discord" as const,
    platformOnly: false,
  };
  expect(line(onlyDiscord, "fr")).toContain("discord uniquement");
  expect(line(fromDiscord, "fr")).toContain("depuis discord");
});
