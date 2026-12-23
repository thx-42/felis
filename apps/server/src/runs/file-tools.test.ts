import { expect, test } from "vitest";
import type { ComputerAccess } from "../computers/access.ts";
import { runRead } from "./file-tools.ts";

const holding = (content: string) =>
  ({
    readFile: async () => ({ content, truncated: false }),
  }) as unknown as ComputerAccess;

test("gives the model a bounded part of a large file, and how to go on", async () => {
  const lines = Array.from({ length: 40_000 }, (_, n) => `line ${n + 1}`);
  const access = holding(lines.join("\n"));
  const whole = await runRead(access, "a", { path: "big.log" }, "en");
  expect(whole.forModel.length).toBeLessThan(101_000);
  expect(whole.forModel).toContain("offset");
  const part = { path: "big.log", offset: 39_999, limit: 2 };
  const end = await runRead(access, "a", part, "en");
  expect(end.forModel).toContain("line 40000");
  expect(end.forModel).not.toContain("cut here");
});
