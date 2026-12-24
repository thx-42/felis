import { catSprite, family } from "./cat.ts";
import { type Frame, fill } from "./frame.ts";
import { clamp, threshold } from "./palette.ts";

/** A felis: a house with a cat's ears, whose windows are its eyes. */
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
  /** A server far away has an antenna, this computer a chimney. */
  antenna?: boolean;
  /** Dashes where a house could stand. */
  plan?: boolean;
  /** How much of it is built, from the ground up. */
  built?: number;
  /** Cats at the windows. */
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
  ear: number;
};

function plan(frame: Frame, walls: Walls, plus: boolean): void {
  const { left, top, width, height, ear } = walls;
  const { ground, palette } = frame;
  const shift = frame.still ? 0 : Math.floor(frame.now / 140);
  let step = 0;
  const dash = (x: number, y: number) => {
    if ((step++ + shift) % 6 < 3) fill(frame, x, y, 1, 1, palette.link);
  };
  const right = left + width + 3;
  const wide = Math.round(ear * 1.35);
  const run = (length: number, at: (k: number) => [number, number]) => {
    for (let k = 0; k < length; k++) dash(...at(k));
  };
  run(height, (k) => [left, ground - 1 - k]);
  run(ear, (k) => [left - 3 + k * 0.3, top - k]);
  run(ear, (k) => [left - 3 + ear * 0.3 + k * 1.05, top - ear + k]);
  run(width - 2 * wide, (k) => [left + wide + k, top]);
  run(ear, (k) => [right - wide + k * 1.05, top - k]);
  run(ear, (k) => [right - ear * 0.3 + k * 0.3, top - ear + k]);
  run(height, (k) => [left + width - 1, top + k]);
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

function roof(frame: Frame, walls: Walls, house: House): void {
  const { left, top, width, ear } = walls;
  const colors = roofColors(frame, house.hue);
  const wide = Math.round(ear * 1.35);
  for (const right of [false, true]) {
    for (let k = 0; k < ear; k++) {
      const row = Math.max(2, Math.round((wide * (k + 1)) / ear));
      const inset = Math.round((wide - row) * 0.22);
      const x = right ? left + width + 3 - inset - row : left - 3 + inset;
      fill(frame, x, top - ear + k, row, 1, colors.roof);
      if (k <= 4 || k >= ear - 1) continue;
      const pink = Math.max(1, Math.round(row * 0.42));
      const side = Math.round(row * 0.24);
      const at = right ? x + row - pink - side : x + side;
      fill(frame, at, top - ear + k, pink, 1, "#f79a9a");
    }
  }
  const middle = left + width / 2;
  const { edge } = frame.palette;
  if (house.antenna) {
    const on = frame.still || Math.sin(frame.now / 300) > 0;
    fill(frame, middle - 1, top - 16, 1, 16, edge);
    fill(frame, middle - 2, top - 18, 3, 3, on ? "#ff8d85" : edge);
  } else {
    fill(frame, middle - 1, top - 9, 7, 10, edge);
    fill(frame, middle - 2, top - 10, 9, 2, colors.edge);
  }
  fill(frame, left - 3, top, width + 6, 6, colors.roof);
  fill(frame, left - 3, top + 5, width + 6, 1, colors.edge);
}

function bricks(frame: Frame, walls: Walls): void {
  const { left, top, width, height } = walls;
  const { wall, side } = frame.palette;
  fill(frame, left, top, width, height, wall);
  fill(frame, left + width - 5, top + 6, 5, height - 6, side);
  for (let row = 0; row < height - 10; row += 6) {
    for (let x = 0; x < width - 8; x += 13) {
      const shift = row % 12 ? 6 : 0;
      fill(frame, left + 2 + x + shift, top + 10 + row, 4, 1, side);
    }
  }
}

function resident(frame: Frame, box: Walls, right: boolean): void {
  const { image } = catSprite(family[right ? 1 : 0]);
  const size = box.width + 2;
  const sway = frame.still ? 0 : Math.sin(frame.now / 600 + (right ? 2 : 0));
  const { g } = frame;
  g.save();
  g.beginPath();
  g.rect(box.left, box.top, box.width, box.height);
  g.clip();
  const y = Math.round(box.top + box.height - size * 0.72 + sway * 1.2);
  g.drawImage(image, box.left - 1, y, size, size);
  g.restore();
}

function windows(frame: Frame, walls: Walls, house: House, light: number) {
  const { palette, now, still } = frame;
  const width = Math.round(walls.width * 0.2);
  const height = Math.round(width * 1.1);
  const top = walls.top + (walls.height < 60 ? 11 : 14);
  const margin = Math.round(walls.width * 0.16);
  // They blink, like eyes, when somebody is home.
  const shut = !still && light > 0.9 && (now + house.x * 37) % 5200 < 130;
  for (const right of [false, true]) {
    const left = right
      ? walls.left + walls.width - width - margin
      : walls.left + margin;
    fill(frame, left - 1, top - 1, width + 2, height + 2, palette.edge);
    if (shut) {
      fill(frame, left, top, width, height, palette.wall);
      fill(frame, left, top + height / 2, width, 1, palette.edge);
      continue;
    }
    for (let y = top; y < top + height; y++) {
      for (let x = left; x < left + width; x++) {
        const on = light > threshold(x, y);
        fill(frame, x, y, 1, 1, on ? palette.lamp : palette.unlit);
      }
    }
    if (house.family && light > 0.8) {
      resident(frame, { left, top, width, height, ear: 0 }, right);
      continue;
    }
    fill(frame, left + width / 2 - 1, top, 1, height, palette.edge);
    fill(frame, left, top + height / 2, width, 1, palette.edge);
  }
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
    const left = Math.round(walls.left + walls.width / 2 + 2 + drift);
    const top = Math.round(walls.top - 12 - age * 26);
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
  const ear = Math.round(house.width * 0.26);
  const { width, height, built } = house;
  const top = frame.ground - height;
  const walls = { left, top, width, height, ear };
  if (house.plan) plan(frame, walls, built === undefined);
  if (house.plan && built === undefined) return;
  const line = frame.ground - Math.round((height + ear) * clamp(built ?? 1));
  frame.g.save();
  if (built !== undefined) {
    frame.g.beginPath();
    frame.g.rect(0, line, frame.width, frame.height);
    frame.g.clip();
  }
  bricks(frame, walls);
  roof(frame, walls, house);
  windows(frame, walls, house, state.light);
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
