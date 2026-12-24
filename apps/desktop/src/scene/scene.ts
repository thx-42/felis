import type { Frame } from "./frame.ts";
import { drawGathering, type Gathering, type Point } from "./gathering.ts";
import { Hero } from "./hero.ts";
import { drawHouse, type House, type HouseState } from "./house.ts";
import { type Backdrop, landscape } from "./landscape.ts";
import { clamp, confetti, mix, palettes } from "./palette.ts";
import { Papers, phone, Sparks, thread } from "./props.ts";
import { open, reveal } from "./veil.ts";

/** What a screen asks of the landscape, in its own pixels. */
export type Target = {
  camera: number;
  /** Where the cat goes; none when it is not there. */
  cat?: number;
  ground: number;
  houses: House[];
  /** Papers fly to the cat. */
  papers?: boolean;
  /** The middle of a phone standing there, tied to the house at `from`. */
  phone?: { x: number; from: number };
  asleep?: boolean;
  /** The door opens and the cat goes in. */
  enter?: boolean;
};

export type Size = { width: number; height: number };
/** Read at each image: a screen may change what it asks as it goes. */
export type View = (size: Size, elapsed: number) => Target;

export type SceneOptions = Backdrop & {
  /** How many CSS pixels one of the landscape's takes, for a given size. */
  pixel: (size: Size) => number;
  /** The shortest hop of the cat. */
  stride: number;
  onEntered?: () => void;
};

const empty: View = () => ({ camera: 0, ground: 1, houses: [] });

/**
 * The landscape behind the app's own screens (D-413): felis is a house with a
 * cat's ears, and one cat lives there. Screens never change it, they move the
 * camera and the cat.
 */
export class Scene {
  readonly #canvas: HTMLCanvasElement;
  readonly #g: CanvasRenderingContext2D;
  readonly #options: SceneOptions;
  readonly #hero: Hero;
  readonly #papers = new Papers();
  readonly #sparks = new Sparks();
  readonly #dark = matchMedia("(prefers-color-scheme: dark)");
  readonly #calm = matchMedia("(prefers-reduced-motion: reduce)");
  readonly #states = new Map<string, HouseState>();
  #view = empty;
  #started = 0;
  #last = 0;
  #camera = 0;
  #ground = 0;
  #phone = 0;
  #enteredAt: number | undefined;
  #gathering: Gathering | undefined;
  #reveal: { start: number; around: Point } | undefined;
  #opening: { start: number; length: number; done: () => void } | undefined;

  constructor(canvas: HTMLCanvasElement, options: SceneOptions) {
    const g = canvas.getContext("2d", { willReadFrequently: true });
    if (g === null) throw new Error("This page cannot draw");
    this.#canvas = canvas;
    this.#g = g;
    this.#options = options;
    this.#hero = new Hero(options.stride);
    const loop = (now: number) => {
      // Nothing moves by itself: a few images a second follow the changes.
      if (!this.still || now - this.#last > 200) this.#paint(now);
      requestAnimationFrame(loop);
    };
    requestAnimationFrame(loop);
  }

  get still(): boolean {
    return this.#calm.matches;
  }

  get size(): Size {
    const { clientWidth, clientHeight } = this.#canvas;
    const pixel = this.#options.pixel({
      width: clientWidth,
      height: clientHeight,
    });
    return {
      width: Math.ceil(clientWidth / pixel),
      height: Math.ceil(clientHeight / pixel),
    };
  }

  /** Goes to another screen; `cut` jumps there instead of travelling. */
  show(view: View, cut = false): void {
    const target = view(this.size, 0);
    this.#view = view;
    this.#started = performance.now();
    this.#enteredAt = undefined;
    this.#gathering = undefined;
    this.#reveal = undefined;
    this.#papers.clear();
    if (!cut && Math.abs(this.#camera - target.camera) < 330) return;
    this.#camera = target.camera;
    this.#ground = target.ground;
    this.#phone = 0;
    this.#hero.place(target.cat ?? target.camera);
    this.#states.clear();
    this.#sparks.clear();
  }

  /** The first screen: a star falls, becomes the cat, and the landscape appears. */
  arrive(view: View): void {
    this.show(view, true);
    const { camera, cat = camera, ground } = view(this.size, 0);
    const star = { x: cat - camera, y: ground - 14 };
    const from = [
      star,
      { x: star.x - 3, y: star.y + 2 },
      { x: star.x + 3, y: star.y - 2 },
      { x: star.x, y: star.y - 5 },
    ];
    this.#reveal = { start: 0.75, around: star };
    this.#gathering = { start: 0.75, length: 1.1, from, star };
  }

  /** The squares of a scanned code fly off and make the cat. */
  gather(view: View, from: Point[]): void {
    this.show(view, true);
    const first = from[0];
    if (first === undefined) return;
    const color = this.#dark.matches ? "#ffffff" : "#0b0b0d";
    const around = from[Math.floor(from.length / 2)] ?? first;
    this.#gathering = { start: 0.12, length: 1.35, from, color, large: true };
    this.#reveal = { start: 0.1, around };
  }

  celebrate(at: { x: number; up: number }, count = 90): void {
    if (this.still) return;
    const from = { x: at.x - this.#camera, y: this.#ground - at.up };
    this.#sparks.burst(from, count, confetti, 1.7);
  }

  /** Opens the landscape on what is behind the page, from the cat. */
  open(seconds: number): Promise<void> {
    if (this.still) return Promise.resolve();
    return new Promise((done) => {
      this.#opening = { start: performance.now(), length: seconds, done };
    });
  }

  #frame(now: number): Frame {
    const { width, height } = this.size;
    if (this.#canvas.width !== width || this.#canvas.height !== height) {
      this.#canvas.width = width;
      this.#canvas.height = height;
    }
    this.#g.imageSmoothingEnabled = false;
    const night = this.#dark.matches;
    return {
      g: this.#g,
      width,
      height,
      palette: palettes[night ? "night" : "day"],
      night,
      now,
      still: this.still,
      camera: Math.round(this.#camera),
      ground: Math.round(this.#ground),
    };
  }

  #paint(now: number): void {
    const { clientWidth, clientHeight } = this.#canvas;
    if (clientWidth === 0 || clientHeight === 0) return;
    const dt = clamp((now - this.#last) / 1000, 0, 0.05);
    this.#last = now;
    const elapsed = this.still ? 99 : (now - this.#started) / 1000;
    const target = this.#view(this.size, elapsed);
    const follow = (speed: number) =>
      this.still ? 1 : 1 - Math.exp(-dt * speed);
    this.#camera = mix(this.#camera, target.camera, follow(4.6));
    this.#ground = mix(this.#ground, target.ground, follow(4.6));
    this.#phone = mix(this.#phone, target.phone ? 1 : 0, follow(6));
    const frame = this.#frame(now);
    landscape(frame, this.#options);
    if (target.phone && this.#phone > 0.02) {
      thread(frame, target.phone.from, target.phone.x - 24);
    }
    for (const house of target.houses) {
      this.#house(frame, house, target, elapsed, follow);
    }
    const screen =
      target.phone && this.#phone > 0.02
        ? phone(frame, target.phone.x, 1 - (1 - this.#phone) ** 3)
        : undefined;
    this.#uncover(frame, elapsed);
    this.#papers.draw(frame, dt, target.papers === true, this.#hero.x, (at) => {
      this.#sparks.burst(at, 12, ["#ffd98a", "#7b93ff", "#eef0ff"], 0.8);
      this.#hero.jump();
    });
    const inside =
      target.phone && Math.abs(this.#hero.x - target.phone.x) < 3
        ? screen
        : undefined;
    this.#cat(frame, target, elapsed, dt, inside);
    this.#sparks.draw(frame, dt);
    this.#leave(frame, now);
  }

  #house(
    frame: Frame,
    house: House,
    target: Target,
    elapsed: number,
    follow: (speed: number) => number,
  ): void {
    const state = this.#states.get(house.id) ?? {
      light: this.still ? house.lit : house.lit * 0.3,
      door: 0,
    };
    this.#states.set(house.id, state);
    const closing =
      target.enter &&
      elapsed > (this.#enteredAt ?? Number.POSITIVE_INFINITY) + 0.7;
    const ajar = house.door && elapsed > 0.35 && !closing;
    state.light = mix(state.light, house.lit, follow(3));
    state.door = mix(state.door, ajar ? 1 : 0, follow(5.4));
    drawHouse(frame, house, state);
  }

  #cat(
    frame: Frame,
    target: Target,
    elapsed: number,
    dt: number,
    inside: { x: number; y: number; width: number; height: number } | undefined,
  ): void {
    if (target.cat === undefined) return;
    if (this.#gathering !== undefined && !this.still) {
      const whole = drawGathering(frame, this.#gathering, target.cat, elapsed);
      if (!whole) return;
      this.#gathering = undefined;
      this.#hero.land(target.cat);
      const at = { x: target.cat - frame.camera, y: frame.ground - 16 };
      const { star, link, lamp } = frame.palette;
      this.#sparks.burst(at, 26, [star, link, lamp]);
    }
    if (this.still) this.#hero.place(target.cat);
    else if (this.#enteredAt === undefined) {
      this.#hero.step(target.cat, dt, !target.asleep && !target.enter);
    }
    const there = this.#hero.resting && Math.abs(target.cat - this.#hero.x) < 2;
    if (target.enter && there && elapsed > 0.9 && !this.#enteredAt) {
      this.#enteredAt = elapsed;
      this.#options.onEntered?.();
    }
    const size =
      this.#enteredAt === undefined
        ? 1
        : clamp(1 - (elapsed - this.#enteredAt) / 0.5);
    if (size <= 0.05) return;
    const asleep = target.asleep === true;
    this.#hero.draw(frame, { asleep, size, ...(inside ? { inside } : {}) });
  }

  /** Under the star and the squares, which cross what is still hidden. */
  #uncover(frame: Frame, elapsed: number): void {
    if (this.#reveal === undefined) return;
    const progress = (elapsed - this.#reveal.start) / 1.2;
    if (progress < 1) reveal(frame, this.#reveal.around, progress);
    else this.#reveal = undefined;
  }

  #leave(frame: Frame, now: number): void {
    if (this.#opening === undefined) return;
    const { start, length, done } = this.#opening;
    const progress = clamp((now - start) / 1000 / length);
    const around = {
      x: this.#hero.x - frame.camera,
      y: frame.ground - 12,
    };
    open(frame, around, progress);
    if (progress === 1) done();
  }
}
