// The mood pad's two axes become design tokens, readable at every corner.
import type { DesignToken } from "@felis/shared";
import { expect, test } from "vitest";
import {
  contrastRatio,
  moodColors,
  moodTokens,
  motionChanges,
  motionOn,
  readMood,
  spaceChanges,
  spaceValue,
} from "./mood-model.ts";

const corners = [
  { x: 0, y: 0 },
  { x: 1, y: 0 },
  { x: 0, y: 1 },
  { x: 1, y: 1 },
];

test("the four corners of the mood pad keep the ink readable on the background", () => {
  for (const mood of corners) {
    const colors = moodColors(mood);
    expect(colors.background).toMatch(/^#[0-9A-F]{6}$/);
    expect(colors.ink).toMatch(/^#[0-9A-F]{6}$/);
    expect(colors.accent).toMatch(/^#[0-9A-F]{6}$/);
    expect(contrastRatio(colors.ink, colors.background)).toBeGreaterThanOrEqual(
      4.5,
    );
  }
  // Day and night really change the background, and calm and wild the chroma.
  expect(moodColors({ x: 0, y: 0 }).background).not.toBe(
    moodColors({ x: 0, y: 0.5 }).background,
  );
  expect(moodColors({ x: 0, y: 0 }).background).not.toBe(
    moodColors({ x: 1, y: 0 }).background,
  );
});

test("mood tokens change the design's colour roles and leave the rest alone", () => {
  const tokens: DesignToken[] = [
    { name: "--background", label: "Fond", type: "color", value: "#FFFFFF" },
    { name: "--ink", label: "Encre", type: "color", value: "#1B1714" },
    { name: "--accent", label: "Accent", type: "color", value: "#4A63E6" },
    { name: "--font", label: "Police", type: "font", value: "system-ui" },
  ];
  const changed = moodTokens(tokens, { x: 1, y: 1 });
  expect(changed.map((token) => token.name)).toEqual([
    "--background",
    "--ink",
    "--accent",
  ]);
  const night = moodColors({ x: 1, y: 1 });
  expect(changed).toContainEqual({
    name: "--background",
    value: night.background,
  });
  expect(changed).toContainEqual({ name: "--ink", value: night.ink });
  expect(
    moodTokens(tokens, { x: 0, y: 0 }).map((token) => token.name),
  ).toContain("--background");
  expect(readMood(tokens).y).toBeLessThan(0.05);
});

test("space steps the design's spacing tokens, and motion flips the animated switch", () => {
  const tokens: DesignToken[] = [
    { name: "--space", label: "Espace", type: "length", value: "16px" },
    { name: "--gap", label: "Écart", type: "length", value: "8px" },
    { name: "--motion", label: "Mouvement", type: "number", value: "1" },
  ];
  expect(spaceValue(tokens)).toBe(16);
  expect(spaceChanges(tokens, 2)).toEqual([
    { name: "--space", value: "18px" },
    { name: "--gap", value: "9px" },
  ]);
  expect(spaceChanges([], 2)).toEqual([{ name: "--space", value: "18px" }]);
  expect(motionOn(tokens)).toBe(true);
  expect(motionChanges(tokens, false)).toEqual([
    { name: "--motion", value: "0" },
  ]);
  const still: DesignToken = {
    name: "--motion",
    label: "Mouvement",
    type: "number",
    value: "0",
  };
  expect(motionOn([still])).toBe(false);
});
