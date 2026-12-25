import { type Frame, fill } from "./frame.ts";
import { clamp, type Palette, threshold } from "./palette.ts";

type Box = { x: number; y: number; width: number; height: number };

const phoneSize = { width: 46, height: 72 };

/** A phone standing on the ground, `raised` out of it from 0 to 1. Returns its screen. */
export function phone(frame: Frame, middle: number, raised: number): Box {
  const { width, height } = phoneSize;
  const { g, ground, palette } = frame;
  const x = Math.round(middle - width / 2 - frame.camera);
  const y = Math.round(ground + 3 - height * raised);
  const screen = { x: x + 4, y: y + 6, width: width - 8, height: height - 14 };
  g.save();
  g.beginPath();
  g.rect(0, 0, frame.width, ground + 3);
  g.clip();
  fill(frame, x + 2, y, width - 4, height, palette.edge);
  fill(frame, x, y + 2, width, height, palette.edge);
  fill(frame, x + 2, y + 2, width - 4, height, palette.phone);
  fill(frame, screen.x, screen.y, screen.width, screen.height, palette.screen);
  fill(frame, x + 18, y + 3, 10, 1, palette.edge);
  for (let row = 0; row < 30; row++) {
    for (let column = 0; column < screen.width; column++) {
      if ((1 - row / 30) * 0.8 <= threshold(column, row)) continue;
      const { screenGlow } = palette;
      fill(frame, screen.x + column, screen.y + row, 1, 1, screenGlow);
    }
  }
  g.restore();
  return screen;
}

/** What travels between the house and the phone. */
export function thread(frame: Frame, from: number, to: number): void {
  const { palette, ground, camera, now, still } = frame;
  for (let x = from; x < to; x += 4) {
    fill(frame, x - camera, ground - 1, 2, 1, palette.link);
  }
  if (still) return;
  for (let k = 0; k < 3; k++) {
    const along = (now / 1500 + k / 3) % 1;
    const back = k === 1;
    const x = from + (to - from) * (back ? 1 - along : along) - camera;
    const y = ground - 4 - Math.sin(along * Math.PI) * 10;
    fill(frame, x - 1, y, 3, 3, back ? palette.lamp : palette.link);
  }
}

type Draw = (
  put: (x: number, y: number, w: number, h: number, color: string) => void,
  palette: Palette,
) => void;

/** What the cats take care of: mail, papers, dates, pictures. */
const papers: Draw[] = [
  (put, { paper, ink }) => {
    put(0, 0, 14, 10, paper);
    for (let k = 0; k < 7; k++) {
      put(k, Math.trunc(k * 0.8), 1, 1, ink);
      put(13 - k, Math.trunc(k * 0.8), 1, 1, ink);
    }
    put(11, -2, 4, 4, "#ff8d85");
  },
  (put, { paper, ink }) => {
    put(0, 0, 11, 13, paper);
    put(2, 3, 7, 1, ink);
    put(2, 6, 7, 1, ink);
    put(2, 9, 4, 1, ink);
  },
  (put, { paper, ink }) => {
    put(0, 0, 13, 12, paper);
    put(0, 0, 13, 4, "#7b93ff");
    for (let k = 0; k < 6; k++) {
      const color = k === 4 ? "#ff8d85" : ink;
      put(2 + (k % 3) * 4, 6 + Math.trunc(k / 3) * 3, 2, 2, color);
    }
  },
  (put, { paper }) => {
    put(0, 0, 14, 11, paper);
    put(1, 1, 12, 7, "#8fd4a8");
    put(3, 4, 4, 4, "#4aa874");
    put(9, 2, 2, 2, "#ffd98a");
  },
];

export function paper(frame: Frame, kind: number, x: number, y: number): void {
  papers[kind % papers.length]?.(
    (dx, dy, width, height, color) =>
      fill(frame, x + dx, y + dy, width, height, color),
    frame.palette,
  );
}

/** The tick over the cat's head once a paper is dealt with. */
export function tick(frame: Frame, x: number, y: number): void {
  const strokes = [-4, -3, -2, -1, 0, 1, 2, 3, 4];
  for (const dx of strokes) {
    const dy = dx < 0 ? dx + 4 : 2 - dx;
    fill(frame, x + dx, y + dy, 2, 2, "#5fdc90");
  }
}

/** Z after Z, from a sleeping cat. */
export function snores(frame: Frame, x: number, y: number): void {
  if (frame.still) return;
  const { star } = frame.night ? frame.palette : { star: frame.palette.edge };
  for (let k = 0; k < 3; k++) {
    const age = (frame.now / 3000 + k / 3) % 1;
    if (age > 0.85) continue;
    const left = x - 2 + age * 10 + Math.sin(age * 6) * 2;
    const top = y + 4 - age * 26;
    const size = 2 + Math.round(age * 2);
    fill(frame, left, top, size + 1, 1, star);
    fill(frame, left, top + size, size + 1, 1, star);
    for (let z = 0; z < size; z++) {
      fill(frame, left + size - z, top + z, 1, 1, star);
    }
  }
}

type Spark = {
  x: number;
  y: number;
  vx: number;
  vy: number;
  left: number;
  size: number;
  color: string;
};

/** Pixels thrown in the air, that fall and bounce on the ground. */
export class Sparks {
  #sparks: Spark[] = [];

  burst(
    at: { x: number; y: number },
    count: number,
    colors: string[],
    force = 1,
  ): void {
    for (let k = 0; k < count; k++) {
      const angle = Math.random() * 2 * Math.PI;
      const speed = (0.4 + Math.random()) * 46 * force;
      this.#sparks.push({
        ...at,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - 34 * force,
        left: 0.6 + Math.random() * 0.7,
        size: Math.random() < 0.4 ? 2 : 1,
        color: colors[k % colors.length] ?? "#ffffff",
      });
    }
  }

  draw(frame: Frame, dt: number): void {
    for (const spark of this.#sparks) {
      spark.left -= dt;
      spark.vy += 120 * dt;
      spark.x += spark.vx * dt;
      spark.y += spark.vy * dt;
      if (spark.y > frame.ground && spark.vy > 0) {
        spark.y = frame.ground;
        spark.vy *= -0.4;
        spark.vx *= 0.6;
      }
      fill(frame, spark.x, spark.y, spark.size, spark.size, spark.color);
    }
    this.#sparks = this.#sparks.filter(({ left }) => left > 0);
  }

  clear(): void {
    this.#sparks = [];
  }
}

type Paper = { age: number; kind: number; x: number; y: number };

/** Papers that fly to the cat, one after the other. */
export class Papers {
  #papers: Paper[] = [];
  #last = 0;
  #count = 0;
  #tick: { left: number; x: number; y: number } | undefined;

  /** Draws them; `onCaught` runs when the cat gets one, where it does. */
  draw(
    frame: Frame,
    dt: number,
    coming: boolean,
    cat: number,
    onCaught: (at: { x: number; y: number }) => void,
  ): void {
    if (coming && frame.now - this.#last > 900) {
      this.#last = frame.now;
      this.#papers.push({
        age: 0,
        kind: this.#count++,
        x: Math.random() < 0.5 ? -16 : frame.width + 4,
        y: 30 + Math.random() * 50,
      });
    }
    const goal = { x: cat - frame.camera, y: frame.ground - 28 };
    this.#papers = this.#papers.filter((one) => {
      one.age += dt / 1.15;
      if (one.age >= 1) {
        this.#tick = { left: 1, x: goal.x, y: goal.y - 8 };
        onCaught(goal);
        return false;
      }
      const lift = Math.sin(one.age * Math.PI) * 24;
      const x = one.x + (goal.x - 7 - one.x) * one.age;
      const y = one.y + (goal.y - 2 - one.y) * one.age ** 2 - lift;
      paper(frame, one.kind, x, y);
      return true;
    });
    if (this.#tick === undefined) return;
    this.#tick.left -= dt * 1.5;
    if (this.#tick.left <= 0) this.#tick = undefined;
    else {
      const rise = (1 - clamp(this.#tick.left)) * 12;
      tick(frame, this.#tick.x, this.#tick.y - rise);
    }
  }

  clear(): void {
    this.#papers = [];
    this.#tick = undefined;
  }
}
