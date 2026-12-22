import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { afterAll, expect, test } from "vitest";
import { closeOcr, recognize } from "./ocr.ts";

afterAll(closeOcr);

test("a stuck image fails alone: the one beside it is still read", async () => {
  const receipt = await readFile(
    join(import.meta.dirname, "testing", "receipt.png"),
  );
  const [stuck, beside, behind] = await Promise.allSettled([
    recognize(receipt, 1),
    recognize(receipt),
    recognize(receipt),
  ]);
  expect(stuck.status).toBe("rejected");
  for (const one of [beside, behind])
    expect(one).toMatchObject({ value: expect.stringContaining("TOTAL") });
}, 30_000);
