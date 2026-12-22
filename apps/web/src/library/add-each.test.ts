import { expect, test } from "vitest";
import { addEach } from "./add-each.ts";

test("a refused file does not keep the others from going", async () => {
  const sent: number[] = [];
  const files = Array.from({ length: 12 }, (_, index) => index);
  await expect(
    addEach(files, async (file) => {
      if (file === 2) throw new Error("too large");
      sent.push(file);
      return file;
    }),
  ).rejects.toThrow("too large");
  expect(sent.sort((a, b) => a - b)).toEqual(files.filter((f) => f !== 2));
});
