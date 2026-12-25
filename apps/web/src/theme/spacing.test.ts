import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const sequence = new Set([0, 1, 2, 3, 5, 8, 13, 21, 34, 55, 89]);
// A negative margin that centres an object on half its size is a size, not a space.
const centring = new Set(["-46px -42px", "-38px -37px", "-23px 0 0 -22px"]);
const halves = new Set([-32, -56, -70]);
const declaration =
  /(?<![\w-])(?:margin|padding|gap|row-gap|column-gap)(?:-[a-z-]+)?\s*:\s*([^;{}]+)/g;

function sheets(folder: string): string[] {
  return readdirSync(folder, { recursive: true, encoding: "utf8" })
    .filter((file) => file.endsWith(".css"))
    .map((file) => join(folder, file));
}

function offSequence(file: string): string[] {
  return [...readFileSync(file, "utf8").matchAll(declaration)].flatMap(
    ([line, value = ""]) => {
      if (centring.has(value.trim())) return [];
      const wrong = [...value.matchAll(/-?\d*\.?\d+(?=px)/g)]
        .map(([number]) => Number(number))
        .filter(
          (n) =>
            Math.abs(n) < 100 && !halves.has(n) && !sequence.has(Math.abs(n)),
        );
      return wrong.length > 0 ? [`${file}: ${line}`] : [];
    },
  );
}

describe("spacing", () => {
  it("only uses Fibonacci steps in the web and desktop style sheets", () => {
    const files = ["../", "../../../desktop/src/"].flatMap((path) =>
      sheets(fileURLToPath(new URL(path, import.meta.url))),
    );

    expect(files.length).toBeGreaterThan(30);
    expect(files.flatMap(offSequence)).toEqual([]);
  });
});
