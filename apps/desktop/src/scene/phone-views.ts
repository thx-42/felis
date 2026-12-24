import type { House } from "./house.ts";
import type { Size } from "./layers.ts";
import type { View } from "./scene.ts";

/** One pixel of the landscape is three points of the phone. */
export const phonePixel = 3;
/** What is left under the ground line; `panelHeight` in the phone app. */
const panelHeight = 394;

/** What the phone app says of the felis being linked. */
export type PhoneState = { found?: boolean };

const homeAt = 203;
const plotAt = 306;

const ground = ({ height }: Size) =>
  Math.max(84, Math.round(height - panelHeight / phonePixel));

const home = (lit: number, more: Partial<House> = {}): House => ({
  id: "home",
  x: homeAt,
  width: 76,
  height: 50,
  lit,
  ...more,
});
const plot = (more: Partial<House> = {}): House => ({
  id: "plot",
  x: plotAt,
  width: 66,
  height: 46,
  lit: 0,
  plan: true,
  ...more,
});

/** The cat in front of its house: where most of the screens are. */
const outside =
  (house: House, asleep = false): View =>
  (size) => ({
    camera: 125,
    cat: 146,
    ground: ground(size),
    houses: [house],
    asleep,
  });

/** The landscape of each screen of the phone app, by its name there. */
export const phoneViews = {
  work: (size, elapsed) => ({
    camera: 0,
    cat: 65,
    ground: ground(size),
    houses: [home(1)],
    papers: elapsed > 2.2 && elapsed < 90,
  }),
  live: outside(home(1, { family: true })),
  carry: (size) => ({
    camera: 265,
    cat: 330,
    ground: ground(size),
    houses: [home(1, { family: true })],
    phone: { x: 330, from: homeAt + 46 },
  }),
  have: (size) => ({
    camera: 178,
    cat: 243,
    ground: ground(size),
    houses: [home(1), plot({ x: 290 })],
  }),
  none: (size, elapsed) => ({
    camera: 225,
    cat: 247,
    ground: ground(size),
    houses: [plot({ built: (elapsed * 0.16) % 1.35 })],
  }),
  find: (size) => ({ camera: 60, cat: 81, ground: ground(size), houses: [] }),
  address: (size, elapsed) => outside(home(state.found ? 1 : 0))(size, elapsed),
  confirm: outside(home(0.28)),
  wait: outside(home(1)),
  done: (size, elapsed) => ({
    camera: 138,
    cat: homeAt,
    ground: ground(size),
    houses: [home(1, { door: true, family: elapsed > 2 })],
    enter: true,
  }),
  notify: outside(home(1, { family: true })),
  expired: outside(home(0.28)),
  offline: outside(home(0), true),
  settings: ({ width, height }) => ({
    camera: 0,
    cat: width - 24,
    ground: height - 4,
    houses: [],
  }),
} satisfies Record<string, View>;

export type PhoneScreen = keyof typeof phoneViews;

let state: PhoneState = {};
export function setPhoneState(next: PhoneState): void {
  state = next;
}

/** Bounds of what the camera read, in points of the screen. */
export type Bounds = { x: number; y: number; width: number; height: number };

/** The dark squares of a code of that size, to send flying: its corners are real, the rest is drawn. */
export function squaresOf(bounds: Bounds): { x: number; y: number }[] {
  const count = 25;
  const corners = [
    [0, 0],
    [count - 7, 0],
    [0, count - 7],
  ] as const;
  const squares: { x: number; y: number }[] = [];
  for (let row = 0; row < count; row++) {
    for (let column = 0; column < count; column++) {
      const corner = corners.find(
        ([x, y]) => column >= x && column < x + 7 && row >= y && row < y + 7,
      );
      const far = corner
        ? Math.max(
            Math.abs(column - corner[0] - 3),
            Math.abs(row - corner[1] - 3),
          )
        : undefined;
      const dark = far === undefined ? Math.random() < 0.5 : far !== 2;
      if (!dark) continue;
      squares.push({
        x: (bounds.x + ((column + 0.5) * bounds.width) / count) / phonePixel,
        y: (bounds.y + ((row + 0.5) * bounds.height) / count) / phonePixel,
      });
    }
  }
  return squares;
}
