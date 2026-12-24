import { catImage, catSize, family } from "./cat.ts";
import { type Frame, fill } from "./frame.ts";
import { clamp, threshold } from "./palette.ts";

/** A felis is a house: a cottage on this computer, a townhouse far away. */
export type House = {
  id: string;
  /** Its middle, on the ground. */
  x: number;
  width: number;
  height: number;
  /** Lamps on (1), off (0), or waiting (between the two). */
  lit: number;
  /** The roof's own hue; none for the blue of felis. */
  hue?: number;
  /** A server far away: a pointed roof with an antenna, instead of a chimney. */
  antenna?: boolean;
  /** Dashes where a house could stand. */
  plan?: boolean;
  /** How much of it is built, from the ground up. */
  built?: number;
  /** Its cats wait in front of it. */
  family?: boolean;
  door?: boolean;
};

/** What changes little by little: the lamps and the door. */
export type HouseState = { light: number; door: number };

type Walls = {
  left: number;
  top: number;
  width: number;
  height: number;
  /** How high the roof is. */
  rise: number;
  pointed: boolean;
};

/** A row of the roof, `row` from the top: where it starts and how wide it is. */
function slope(walls: Walls, row: number): { x: number; width: number } {
  const { left, width, rise, pointed } = walls;
  const eaves = width + 8;
  const top = pointed ? 2 : eaves - rise * 1.5;
  const half = Math.round((top + (eaves - top) * (row / (rise - 1))) / 2);
  return { x: Math.round(left + width / 2) - half, width: half * 2 };
}

function plan(frame: Frame, walls: Walls, plus: boolean): void {
  const { left, top, width, height, rise } = walls;
  const { ground, palette } = frame;
  const shift = frame.still ? 0 : Math.floor(frame.now / 140);
  let step = 0;
  const dash = (x: number, y: number) => {
    if ((step++ + shift) % 6 < 3) fill(frame, x, y, 1, 1, palette.link);
  };
  for (let k = 0; k < height; k++) dash(left, ground - 1 - k);
  for (let k = rise - 1; k >= 0; k--) {
    dash(slope(walls, k).x, top - rise + k);
  }
  const ridge = slope(walls, 0);
  for (let k = 1; k < ridge.width - 1; k++) dash(ridge.x + k, top - rise);
  for (let k = 0; k < rise; k++) {
    const row = slope(walls, k);
    dash(row.x + row.width - 1, top - rise + k);
  }
  for (let k = 0; k < height; k++) dash(left + width - 1, top + k);
  if (!plus) return;
  const middle = left + width / 2;
  fill(frame, middle - 6, ground - height / 2 - 1, 12, 2, palette.link);
  fill(frame, middle - 1, ground - height / 2 - 6, 2, 12, palette.link);
}

function roofColors(frame: Frame, hue: number | undefined) {
  const { roof, roofEdge } = frame.palette;
  if (hue === undefined) return { roof, edge: roofEdge };
  return {
    roof: frame.night ? `oklch(.72 .13 ${hue})` : `oklch(.7 .14 ${hue})`,
    edge: `oklch(.58 .135 ${hue})`,
  };
}

/** Where the smoke comes out. */
const chimney = (walls: Walls) => Math.round(walls.left + walls.width * 0.72);

function roof(frame: Frame, walls: Walls, house: House): void {
  const { left, top, width, rise } = walls;
  const colors = roofColors(frame, house.hue);
  const { edge, side } = frame.palette;
  if (house.antenna) {
    const on = frame.still || Math.sin(frame.now / 300) > 0;
    const x = left + Math.round(width * 0.78);
    fill(frame, x, top - rise - 2, 1, rise, edge);
    fill(frame, x - 3, top - rise + 1, 7, 1, edge);
    fill(frame, x - 1, top - rise - 5, 3, 3, on ? "#ff8d85" : edge);
  } else {
    const x = chimney(walls);
    fill(frame, x - 4, top - rise - 5, 8, rise, side);
    fill(frame, x + 2, top - rise - 5, 2, rise, edge);
    fill(frame, x - 5, top - rise - 6, 10, 2, edge);
  }
  for (let k = 0; k < rise; k++) {
    const row = slope(walls, k);
    const y = top - rise + k;
    fill(frame, row.x, y, row.width, 1, colors.roof);
    // Tiles: a short shade under every other one, shifted at each row.
    if (k % 4 !== 3 || k > rise - 3) continue;
    const shift = k % 8 === 3 ? 0 : 4;
    for (let x = left - 4 + shift; x < left + width + 4; x += 8) {
      if (x < row.x + 2 || x + 4 > row.x + row.width - 2) continue;
      fill(frame, x, y, 4, 1, colors.edge);
    }
  }
  fill(frame, left - 4, top - 1, width + 8, 2, colors.edge);
}

function bricks(frame: Frame, walls: Walls): void {
  const { left, top, width, height } = walls;
  const { wall, side } = frame.palette;
  fill(frame, left, top, width, height, wall);
  fill(frame, left, top + 1, width, 2, side);
  fill(frame, left + width - 4, top, 4, height, side);
  // A few bricks show here and there, and a low course of stone.
  for (let row = 0; row < height - 14; row += 6) {
    const x = (row * 17 + width) % (width - 12);
    fill(frame, left + 3 + x, top + 6 + row, 4, 1, side);
  }
  fill(frame, left, top + height - 3, width, 3, side);
}

/** A pane at `box`, lit little by little, with its frame and its sill. */
function pane(
  frame: Frame,
  box: { left: number; top: number; width: number; height: number },
  light: number,
): void {
  const { palette } = frame;
  const { left, top, width, height } = box;
  fill(frame, left - 1, top - 1, width + 2, height + 2, palette.edge);
  for (let y = top; y < top + height; y++) {
    for (let x = left; x < left + width; x++) {
      const on = light > threshold(x, y);
      fill(frame, x, y, 1, 1, on ? palette.lamp : palette.unlit);
    }
  }
  fill(frame, left + Math.floor(width / 2), top, 1, height, palette.edge);
  fill(frame, left, top + Math.floor(height / 2), width, 1, palette.edge);
}

const petals = ["#ff9f9a", "#ffd98a", "#ff9f9a", "#ffffff"];

function windows(frame: Frame, walls: Walls, light: number): void {
  const { left, top, width, height, rise, pointed } = walls;
  const size = width < 50 ? 9 : 11;
  const margin = Math.round(width * 0.14);
  const y = top + (height < 48 ? 8 : 10);
  for (const x of [left + margin, left + width - margin - size]) {
    pane(frame, { left: x, top: y, width: size, height: size + 2 }, light);
    // A box of flowers on the sill.
    fill(frame, x - 2, y + size + 3, size + 4, 3, frame.palette.edge);
    for (let k = 0; k * 3 < size + 2; k++) {
      const color = petals[k % petals.length] ?? "#ffffff";
      fill(frame, x - 1 + k * 3, y + size + 1 + (k % 2), 2, 2, color);
    }
  }
  if (!pointed) return;
  const loft = { left: Math.round(left + width / 2) - 3, top: top - 11 };
  if (rise > 18) pane(frame, { ...loft, width: 7, height: 7 }, light);
}

/** Its cats, in front of it and on either side of the door. */
export function drawFamily(
  frame: Frame,
  house: House,
  { light }: HouseState,
): void {
  const { g, camera, ground, now, still, scale } = frame;
  const shown = clamp((light - 0.6) / 0.3);
  if (!house.family || shown === 0) return;
  family.forEach((look, index) => {
    const size = catSize * 0.62 * shown;
    const beat = now / 520 + index * 2;
    const breath = still ? 0 : Math.sin(beat) * 0.35;
    const blink = !still && (now + index * 1700) % 4700 < 130;
    const x = house.x - camera + (index ? 1 : -1) * house.width * 0.36;
    const y = ground - size - breath + 1.6;
    const image = catImage(look, scale, blink);
    g.drawImage(image, x - size / 2, y, size, size + breath);
  });
}

function door(frame: Frame, walls: Walls, open: number): void {
  const { ground, palette } = frame;
  const width = Math.round(walls.width * 0.2) + 2;
  const height = 18;
  const left = Math.round(walls.left + (walls.width - width) / 2);
  const inside = open > 0.02 ? palette.lamp : palette.door;
  fill(
    frame,
    left - 1,
    ground - height - 1,
    width + 2,
    height + 1,
    palette.edge,
  );
  fill(frame, left, ground - height, width, height, inside);
  // The step, and a canopy.
  fill(frame, left - 3, ground - 1, width + 6, 1, palette.edge);
  fill(frame, left - 3, ground - height - 3, width + 6, 2, palette.edge);
  if (open >= 0.98) return;
  const leaf = Math.max(1, Math.round(width * (1 - open)));
  fill(frame, left, ground - height, leaf, height, palette.door);
  fill(frame, left + leaf - 3, ground - 9, 1, 2, palette.lamp);
}

/** The light that falls on the ground. */
function glow(frame: Frame, walls: Walls, state: HouseState): void {
  if (state.light <= 0.3 && state.door <= 0.1) return;
  const reach = walls.width / 2 + 9;
  const strength = 0.55 * state.light + 0.5 * state.door;
  const middle = Math.round(walls.left + walls.width / 2);
  for (let y = 0; y < 12; y++) {
    for (let x = Math.ceil(1 - reach); x < reach; x++) {
      const level = strength * (1 - y / 12) * (1 - Math.abs(x) / reach);
      if (level > threshold(middle + x, y)) {
        fill(frame, middle + x, frame.ground + 1 + y, 1, 1, frame.palette.glow);
      }
    }
  }
}

function smoke(frame: Frame, walls: Walls): void {
  for (let k = 0; k < 4; k++) {
    const age = (frame.now / 2600 + k / 4) % 1;
    const size = 2 + Math.round(age * 4);
    const drift = Math.sin(age * 5 + k) * 3 + age * 6;
    const left = Math.round(chimney(walls) - 2 + drift);
    const top = Math.round(walls.top - walls.rise - 8 - age * 26);
    for (let x = left; x < left + size; x++) {
      for (let y = top; y < top + size; y++) {
        if (1 - age > threshold(x, y)) {
          fill(frame, x, y, 1, 1, frame.palette.smoke);
        }
      }
    }
  }
}

function sparks(frame: Frame, walls: Walls, top: number): void {
  const beat = Math.floor(frame.now / 90);
  for (let k = 0; k < 7; k++) {
    const x = walls.left + ((k * 29 + beat * 11) % walls.width);
    fill(frame, x, top - 2 - ((k * 7 + beat) % 5), 2, 1, frame.palette.lamp);
  }
}

export function drawHouse(frame: Frame, house: House, state: HouseState): void {
  const left = Math.round(house.x - frame.camera - house.width / 2);
  if (left > frame.width + 30 || left + house.width < -30) return;
  const pointed = house.antenna === true;
  const rise = Math.round(house.width * (pointed ? 0.42 : 0.28));
  const { width, height, built } = house;
  const top = frame.ground - height;
  const walls = { left, top, width, height, rise, pointed };
  if (house.plan) plan(frame, walls, built === undefined);
  if (house.plan && built === undefined) return;
  const line =
    frame.ground - Math.round((height + rise + 7) * clamp(built ?? 1));
  frame.g.save();
  if (built !== undefined) {
    frame.g.beginPath();
    frame.g.rect(0, line, frame.width, frame.height);
    frame.g.clip();
  }
  bricks(frame, walls);
  roof(frame, walls, house);
  windows(frame, walls, state.light);
  door(frame, walls, state.door);
  frame.g.restore();
  if (built !== undefined && built < 1 && !frame.still) {
    sparks(frame, walls, line);
  }
  glow(frame, walls, state);
  if (state.light > 0.9 && !house.antenna && !house.plan && !frame.still) {
    smoke(frame, walls);
  }
}
