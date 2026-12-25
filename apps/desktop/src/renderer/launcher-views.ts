import type { House } from "../scene/house.ts";
import type { Size } from "../scene/layers.ts";
import type { View } from "../scene/scene.ts";

/** What is left for words under the ground line; `--panel` in launcher.css. */
const panelHeight = (height: number) => (height < 680 ? 236 : 296);

/** The landscape's pixels are large, and a little less so in a small window. */
export function pixelSize({ width, height }: Size): number {
  return width >= 1000 && height >= 680 ? 4 : 3;
}

const pixel = () => pixelSize({ width: innerWidth, height: innerHeight });
const ground = () =>
  Math.round((innerHeight - panelHeight(innerHeight)) / pixel());

/** What the pointed half or house, the address and the download change. */
export const pointed: {
  side?: "here" | "away";
  /** The house under the pointer in the village. */
  house: number;
  found: boolean;
  built: number;
} = { house: 0, found: false, built: 0 };

/** Houses are smaller where a title stands right above them. */
const small = () => (innerHeight < 680 ? 0.78 : 1);
const sized = (width: number, height: number) => ({
  width: Math.round(width * small()),
  height: Math.round(height * small()),
});

/** The two houses are where the page has its two halves. */
const here = (width: number): House => ({
  id: "here",
  x: width * 0.25,
  ...sized(78, 52),
  lit: 1,
});
const away = (width: number): House => ({
  id: "away",
  x: width * 0.75,
  ...sized(56, 52),
  hue: 20,
  antenna: true,
  lit: 1,
});
const waiting = 0.28;

/** One house in the middle of the window, the cat beside it. */
function alone(
  local: boolean,
  change: Partial<House>,
  more: { asleep?: boolean; enter?: boolean } = {},
): View {
  return ({ width }) => {
    const house = { ...(local ? here(width) : away(width)), ...change };
    const beside = house.x - house.width / 2 - 20;
    return {
      camera: house.x - width / 2,
      cat: more.enter ? house.x : beside,
      ground: ground(),
      houses: [house],
      ...more,
    };
  };
}

/** The buttons under the houses, which say where each one stands. */
function columns(): { x: number; scroll: number }[] {
  const list = document.getElementById("houses");
  if (list === null) return [];
  return [...list.children].map((child) => {
    const { offsetLeft = 0, offsetWidth = 0 } =
      child instanceof HTMLElement ? child : {};
    return {
      x: (offsetLeft + offsetWidth / 2) / pixel(),
      scroll: list.scrollLeft / pixel(),
    };
  });
}

/** Far from the two houses, so that going there is a cut and not a trip. */
const villageAt = 2000;
const hues = [20, 165, 305, 75, 195, 345];

export const views = {
  open: ({ width }) => ({
    camera: 0,
    cat: width / 2,
    ground: ground(),
    houses: [],
  }),
  home: ({ width }) => {
    const own = here(width);
    const far = away(width);
    const { side, found } = pointed;
    const cat =
      side === "here"
        ? own.x + own.width / 2 + 18
        : side === "away"
          ? far.x - far.width / 2 - 18
          : width / 2;
    return {
      camera: 0,
      cat,
      ground: ground(),
      houses: [
        { ...own, lit: side === "here" ? 1 : waiting },
        { ...far, lit: found ? 1 : waiting },
      ],
    };
  },
  waking: alone(true, { lit: 0 }, { asleep: true }),
  building: (size, elapsed) =>
    alone(true, {
      lit: pointed.built >= 1 ? 1 : 0,
      plan: true,
      built: Math.max(0.02, pointed.built),
    })(size, elapsed),
  code: alone(false, { lit: waiting }),
} satisfies Record<string, View>;

export const opening = (local: boolean) => alone(local, { lit: 1 });
export const entering = (local: boolean) =>
  alone(local, { lit: 1, door: true }, { enter: true });
export const offline = (local: boolean) =>
  alone(local, { lit: 0 }, { asleep: true });

/** One house for each felis this computer knows, and a place for another. */
export function village(known: { local: boolean; signedIn: boolean }[]): View {
  return () => {
    const places = columns();
    const at = (index: number) => villageAt + (places[index]?.x ?? 0);
    const houses = known.map(({ local, signedIn }, index): House => {
      const spot = {
        id: `known-${index}`,
        x: at(index),
        lit: signedIn ? 1 : 0,
      };
      if (local) return { ...spot, ...sized(68, 54), family: true };
      const hue = hues[index % hues.length] ?? 20;
      const width = index % 2 ? 54 : 60;
      return { ...spot, ...sized(width, 100 - width), hue, antenna: true };
    });
    houses.push({
      id: "add",
      x: at(known.length),
      ...sized(58, 44),
      lit: 0,
      plan: true,
    });
    return {
      camera: villageAt + (places[0]?.scroll ?? 0),
      cat: at(pointed.house),
      ground: ground(),
      houses,
    };
  };
}
