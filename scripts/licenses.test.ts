import { expect, test } from "vitest";
import { licenseAllowed, refused } from "./licenses.ts";

test("a dual license passes when one choice is allowed", () => {
  expect(licenseAllowed("(MIT OR EUPL-1.1+)")).toBe(true);
  expect(licenseAllowed("GPL-3.0-only")).toBe(false);
});

test("copyleft and unknown licenses are refused, named exceptions are not", () => {
  expect(
    refused({
      MIT: [{ name: "a", versions: ["1.0.0"] }],
      "GPL-3.0-or-later": [{ name: "b", versions: ["2.0.0"] }],
      Unknown: [
        { name: "@anthropic-ai/claude-agent-sdk", versions: ["0.2.0"] },
        { name: "mystery", versions: ["0.1.0"] },
      ],
    }),
  ).toEqual(["b@2.0.0: GPL-3.0-or-later", "mystery@0.1.0: Unknown"]);
});

test("a mandatory license cannot be skipped by flattening alternatives", () => {
  expect(licenseAllowed("(MIT OR ISC) AND GPL-3.0-only")).toBe(false);
});

test("inherited properties are not package exceptions", () => {
  expect(
    refused({ Unknown: [{ name: "constructor", versions: ["1"] }] }),
  ).toEqual(["constructor@1: Unknown"]);
});
