import { catSize, catSprite, guideCat } from "./cat.ts";
import { type Frame, fill } from "./frame.ts";
import { clamp, mix } from "./palette.ts";
import { snores } from "./props.ts";

type Hop = {
  age: number;
  length: number;
  from: number;
  to: number;
  up: number;
};

/** The cat one follows from screen to screen: it goes about in hops. */
export class Hero {
  x = 0;
  #height = 0;
  #hop: Hop | undefined;
  #squash = 0;
  readonly #stride: number;

  constructor(stride: number) {
    this.#stride = stride;
  }

  get resting(): boolean {
    return this.#hop === undefined;
  }

  place(x: number): void {
    this.x = x;
    this.#height = 0;
    this.#hop = undefined;
  }

  land(x: number): void {
    this.place(x);
    this.#squash = 1;
  }

  jump(up = 7, length = 0.36): void {
    this.#hop ??= { age: 0, length, from: this.x, to: this.x, up };
  }

  step(goal: number, dt: number, idle: boolean): void {
    const hop = this.#hop;
    if (hop !== undefined) {
      hop.age = clamp(hop.age + dt / hop.length);
      this.x = mix(hop.from, hop.to, hop.age);
      this.#height = Math.sin(hop.age * Math.PI) * hop.up;
      if (hop.age === 1) this.land(hop.to);
      return;
    }
    this.#squash = Math.max(0, this.#squash - dt * 9);
    const left = goal - this.x;
    if (Math.abs(left) > 1) {
      if (this.#squash > 0.2) return;
      const reach = Math.max(this.#stride, Math.abs(left) / 2.6);
      const move = Math.sign(left) * Math.min(Math.abs(left), reach);
      const length = 0.27 + Math.abs(move) / 420;
      const up = 7 + Math.abs(move) * 0.22;
      this.#hop = { age: 0, length, from: this.x, to: this.x + move, up };
    } else if (idle && Math.random() < dt * 0.16) this.jump(6, 0.32);
  }

  /** `size` shrinks it as it goes through a door; `inside` keeps it in a screen. */
  draw(
    frame: Frame,
    options: {
      asleep: boolean;
      size: number;
      inside?: { x: number; y: number; width: number; height: number };
    },
  ): void {
    const { g, now, still, ground } = frame;
    const { asleep, size, inside } = options;
    const blink = !still && now % 4300 < 130;
    const { image } = catSprite(guideCat, asleep || blink);
    const squash = Math.round(this.#squash * 3);
    const breath = asleep
      ? Math.sin(now / 900) * 0.6
      : Math.sin(now / 480) * 0.5;
    const stiff = still || this.#hop !== undefined;
    const width = Math.round(catSize * size) + squash;
    const height =
      Math.round(catSize * size) - squash + (stiff ? 0 : Math.round(breath));
    const x = Math.round(this.x - frame.camera - width / 2);
    const y = Math.round(ground - height + 2 * size - this.#height);
    if (inside !== undefined) {
      g.save();
      if (this.#hop === undefined) {
        g.beginPath();
        g.rect(inside.x, inside.y, inside.width, inside.height);
        g.clip();
        g.drawImage(image, x, y - 14, width, height);
      } else g.drawImage(image, x, y, width, height);
      g.restore();
      return;
    }
    const shadow = Math.round(11 * size - this.#height * 0.25);
    if (shadow > 0) {
      const middle = this.x - frame.camera;
      fill(
        frame,
        middle - shadow,
        ground + 2,
        shadow * 2,
        1,
        frame.palette.shadow,
      );
    }
    g.drawImage(image, x, y, width, height);
    if (asleep) snores(frame, x + width, y);
  }
}
