import {
  agentAppearanceSchema,
  catEyewear,
  catHeadwear,
  catMoods,
  catNeckwear,
} from "@felis/shared";
import { describe, expect, it } from "vitest";
import { defaultAppearance, drawCat, felisAppearance } from "./cat.ts";

const base = agentAppearanceSchema.parse({ hue: 45, pattern: "solid" });
const dOf = (look: typeof base) =>
  Object.values(drawCat(look))
    .flat()
    .map((shape) => `${shape.fill} ${shape.d}`)
    .join("|");

describe("defaultAppearance", () => {
  it("is stable for a handle and differs between agents", () => {
    expect(defaultAppearance("minou", "agent")).toEqual(
      defaultAppearance("minou", "agent"),
    );
    expect(defaultAppearance("minou", "agent")).not.toEqual(
      defaultAppearance("pixel", "agent"),
    );
  });

  it("gives every human the same smiling black cat until they choose", () => {
    for (const handle of ["teo", "ana"]) {
      expect(defaultAppearance(handle, "human")).toMatchObject({
        tone: "black",
        mood: "happy",
      });
    }
  });
});

describe("cat colours", () => {
  it("blends the same forehead gradient into both Siamese ears", () => {
    const { head, ear } = drawCat({ ...base, tone: "siamese" });
    const pixels = new Map<number, string>();
    for (const { fill, d } of [...head, ...ear]) {
      for (const rect of d.matchAll(/M([\d.]+) ([\d.]+)h([\d.]+)v([\d.]+)/g)) {
        const [x = 0, y = 0, w = 0, h = 0] = rect.slice(1).map(Number);
        for (let row = y * 2; row < Math.min(8, (y + h) * 2); row++) {
          for (let i = x * 2; i < (x + w) * 2; i++)
            pixels.set(row * 32 + i, fill);
        }
      }
    }
    const edge = Array.from({ length: 6 }, (_, y) => pixels.get(y * 32 + 4));
    expect(new Set(edge).size).toBe(6);
    for (let row = 0; row < 8; row++) {
      for (let x = 4; x < 12; x++) {
        expect(pixels.get(row * 32 + 31 - x)).toBe(pixels.get(row * 32 + x));
      }
    }
    expect(pixels.get(7 * 32 + 4)).not.toBe(pixels.get(7 * 32 + 11));
  });

  it("tints the mouth and smiling eyes with the coat and raises the tongue into the mouth", () => {
    const laugh = drawCat({ ...base, mood: "laughing" });
    const mint = drawCat({ ...base, hue: 165, mood: "laughing" });
    expect(laugh.face[0]?.fill).not.toBe(mint.face[0]?.fill);
    expect(laugh.eyes[0]?.fill).not.toBe(mint.eyes[0]?.fill);
    expect(laugh.face[0]?.fill).not.toBe(laugh.eyes[0]?.fill);
    expect(laugh.face.at(-1)?.d).toContain("M7.5 10h1v0.5");
  });
});

describe("drawCat", () => {
  it("draws each mood and each headwear differently", () => {
    const moods = new Set(catMoods.map((mood) => dOf({ ...base, mood })));
    const heads = new Set(catHeadwear.map((head) => dOf({ ...base, head })));
    expect(moods.size).toBe(catMoods.length);
    expect(heads.size).toBe(catHeadwear.length);
  });

  it("colours the accessories with the accent hue", () => {
    const worn = drawCat({ ...base, neck: "bowtie", accent: 120 });
    expect(worn.accessories[0]?.fill).toContain("120");
    expect(drawCat(base).accessories).toEqual([]);
  });

  it("keeps the eyes of a black cat coloured", () => {
    const eyes = drawCat({ ...base, tone: "black" }).eyes;
    expect(eyes[0]?.fill).toBe("#ffb347");
  });

  it("draws every accessory as a distinct layer", () => {
    const choices = [
      ...catHeadwear.map((head) => ({ ...base, head })),
      ...catEyewear.map((face) => ({ ...base, face })),
      ...catNeckwear.map((neck) => ({ ...base, neck })),
    ];
    // Each group includes the same bare cat.
    expect(new Set(choices.map(dOf)).size).toBe(choices.length - 2);
  });

  it.each(["classic", "minimal"] as const)(
    "distinguishes focused eyes from neutral eyes and keeps gaze tracking in %s",
    (style) => {
      const neutral = drawCat({ ...base, style });
      const focused = drawCat({ ...base, style, mood: "focused" });
      expect(focused.pupils.length).toBeGreaterThan(0);
      expect([...focused.eyes, ...focused.pupils]).not.toEqual([
        ...neutral.eyes,
        ...neutral.pupils,
      ]);
    },
  );

  it("keeps the ears and gaze but hides classic details on a mascot", () => {
    const drawing = drawCat({
      ...base,
      style: "minimal",
      head: "cap",
      neck: "scarf",
      face: "hearts",
    });
    expect(drawing.ear[0]?.d).toBe(drawCat(base).ear[0]?.d);
    expect(drawing.head[0]?.fill).toBe(drawing.ear[0]?.fill);
    expect(drawing.pupils.map((pupil) => pupil.fill)).toEqual(["#000", "#000"]);
    expect([...drawing.face, ...drawing.eyes, ...drawing.accessories]).toEqual(
      [],
    );
  });
});

describe("agentAppearanceSchema", () => {
  it("completes an appearance written before the new traits", () => {
    expect(base).toMatchObject({
      style: "classic",
      tone: "bright",
      mood: "neutral",
      head: "none",
    });
  });
});

it("keeps the launch silhouette still when Felis blinks", () => {
  expect(felisAppearance).toMatchObject({
    style: "classic",
    tone: "black",
    mood: "happy",
  });
  const awake = drawCat(felisAppearance);
  const closed = drawCat({ ...felisAppearance, mood: "asleep" });
  for (const cat of [awake, closed]) {
    expect(cat.eyes.map((eye) => eye.fill)).toEqual(["#ffb347", "#ffb347"]);
  }
  expect(closed.head).toEqual(awake.head);
  expect(closed.ear).toEqual(awake.ear);
  expect(closed.eyes).not.toEqual(awake.eyes);
});

function pixelsOf(shapes: { d: string }[]) {
  const pixels = new Set<string>();
  for (const { d } of shapes) {
    for (const rect of d.matchAll(
      /M([\d.-]+) ([\d.-]+)h([\d.]+)v([\d.]+)h-[\d.]+z/g,
    )) {
      const [x = 0, y = 0, w = 0, h = 0] = rect.slice(1).map(Number);
      for (let row = Math.round(y * 2); row < Math.round((y + h) * 2); row++)
        for (let col = Math.round(x * 2); col < Math.round((x + w) * 2); col++)
          pixels.add(`${col},${row}`);
    }
  }
  return pixels;
}

it("keeps the ear attached to the head when it twitches upward", () => {
  const looks = [
    { ...base, tone: "siamese" as const },
    { ...base, tone: "black" as const },
    { ...base, style: "minimal" as const },
  ];
  for (const look of looks) {
    const { head, ear } = drawCat(look);
    const headPixels = pixelsOf(head);
    const lifted = new Set(
      [...pixelsOf(ear)].map((pixel) => {
        const [x = 0, y = 0] = pixel.split(",").map(Number);
        return `${x},${y - 1}`;
      }),
    );
    for (const pixel of pixelsOf(ear)) {
      if (!lifted.has(pixel)) expect(headPixels.has(pixel), pixel).toBe(true);
    }
  }
});

it("keeps every resting layer on the 32 by 32 pixel grid", () => {
  const looks = [
    ...catMoods.flatMap((mood) => [
      { ...base, mood },
      { ...base, mood, style: "minimal" as const },
    ]),
    ...catHeadwear.map((head) => ({ ...base, head })),
    ...catEyewear.map((face) => ({ ...base, face })),
    ...catNeckwear.map((neck) => ({ ...base, neck })),
  ];
  for (const look of looks) {
    for (const { d } of Object.values(drawCat(look)).flat()) {
      // The SVG uses two drawing pixels per unit, with the top edge at grid row -3.
      const rectangles = [
        ...d.matchAll(/M([\d.-]+) ([\d.-]+)h([\d.]+)v([\d.]+)h-[\d.]+z/g),
      ];
      expect(rectangles.map(([path]) => path).join("")).toBe(d);
      for (const rect of rectangles) {
        const [x = 0, y = 0, w = 0, h = 0] = rect
          .slice(1)
          .map((n) => Number(n) * 2);
        expect([x, y, w, h].every(Number.isInteger)).toBe(true);
        expect(
          x >= 0 && y >= -3 && x + w <= 32 && y + h <= 29 && w > 0 && h > 0,
        ).toBe(true);
      }
    }
  }
});

it("paints each accessory in its own colour, else in the shared one", () => {
  const worn = { ...base, head: "cap", neck: "tie", accent: 250 } as const;
  const fills = (look: Parameters<typeof drawCat>[0]) =>
    drawCat(look).accessories.map(({ fill }) => fill);
  const shared = fills(worn);
  expect(shared.join()).not.toContain(" 25)");
  const capped = fills({ ...worn, headHue: 25 });
  expect(capped).toContain("oklch(.62 .18 25)");
  expect(capped).toContain("oklch(.62 .18 250)");
});
