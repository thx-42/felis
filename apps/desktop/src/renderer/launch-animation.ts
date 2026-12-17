import { catSprite } from "./cat-sprite.ts";
import { bayer, dockUnit, roundRect } from "./pixel-art.ts";
import { paintWord, wordBox, wordPoints } from "./pixel-word.ts";

const clamp = (v: number) => (v < 0 ? 0 : Math.min(v, 1));
const ease = (v: number) => 1 - (1 - clamp(v)) ** 3;

/**
 * The launch animation of the mockup (docs/maquettes/v1.1/Mac-lancement), driven
 * by real events: the intro plays once, the status follows the connection,
 * and the cat goes up to the title bar when the instance is ready.
 */
export class LaunchAnimation {
  readonly #canvas: HTMLCanvasElement;
  readonly #first: boolean;
  readonly #reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
  #start = performance.now();
  #statusAt: number | undefined;
  #readyAt: number | undefined;
  #dock = { x: 0, y: 0 };
  #lines: string[] = [];
  #readyLabel = "";
  readonly #tag: string | undefined;
  readonly #sprite = catSprite();
  #word = wordPoints();
  #frame = 0;
  #onLeft: (() => void) | undefined;

  /** `tag`, under the name, says which build this is: "Nightly". */
  constructor(canvas: HTMLCanvasElement, first: boolean, tag?: string) {
    this.#tag = tag;
    this.#canvas = canvas;
    this.#first = first;
    void document.fonts.ready.then(() => {
      this.#word = wordPoints();
    });
    const loop = (now: number) => {
      this.#draw(now);
      this.#frame = requestAnimationFrame(loop);
    };
    this.#frame = requestAnimationFrame(loop);
  }

  /** Seconds since the animation started. */
  #time(now: number): number {
    return (now - this.#start) / 1000;
  }

  /** When the intro (pixel, wave, cat, name) is over, in seconds. */
  get introLength(): number {
    return this.#first && !this.#reduced ? 3 : 0;
  }

  /** Shows the connection lines under the name, one after the other. */
  connecting(lines: string[], readyLabel: string): void {
    this.#lines = lines;
    this.#readyLabel = readyLabel;
    this.#statusAt = Math.max(this.#time(performance.now()), this.introLength);
  }

  /** Replaces the lines with one that changes, such as a download's progress. */
  say(line: string): void {
    this.#lines = [line];
  }

  /** The instance is loaded: "Ready", then the cat leaves for the app. */
  ready(dock: { x: number; y: number }, onLeft: () => void): void {
    this.#dock = dock;
    this.#readyAt = this.#time(performance.now());
    this.#onLeft = onLeft;
  }

  stop(): void {
    cancelAnimationFrame(this.#frame);
  }

  /** How far the cat has gone towards the app (0 to 1). */
  #leave(t: number): number {
    if (this.#readyAt === undefined) return 0;
    return ease((t - this.#readyAt - 0.45) / 0.7);
  }

  #draw(now: number): void {
    const t = this.#reduced ? Math.max(this.#time(now), 6) : this.#time(now);
    const width = this.#canvas.clientWidth;
    const height = this.#canvas.clientHeight;
    const ratio = devicePixelRatio || 1;
    if (this.#canvas.width !== width * ratio) {
      this.#canvas.width = width * ratio;
      this.#canvas.height = height * ratio;
    }
    const g = this.#canvas.getContext("2d");
    if (!g) return;
    g.setTransform(ratio, 0, 0, ratio, 0, 0);
    const leave = this.#leave(t);
    if (leave >= 1 && this.#onLeft) {
      const done = this.#onLeft;
      this.#onLeft = undefined;
      done();
    }
    this.#scene(g, width, height, this.#first ? t : t + 3, leave);
  }

  #scene(
    g: CanvasRenderingContext2D,
    W: number,
    H: number,
    t: number,
    leave: number,
  ): void {
    const cx = W / 2;
    const cy = H / 2 - 58;
    g.clearRect(0, 0, W, H);
    g.fillStyle = "#08090d";
    g.globalAlpha = 1 - leave;
    g.fillRect(0, 0, W, H);
    g.globalAlpha = 1;
    const radius = ease((t - 0.5) / 1.9) * Math.max(W, H) * 0.8;
    this.#field(g, W, H, cx, cy, radius, t, leave);
    if (t < 0.6) {
      if (Math.floor(t * 8) % 2 === 0) {
        g.fillStyle = "#c5cfff";
        g.fillRect(cx - 3, cy - 3, 6, 6);
      }
      return;
    }
    this.#cat(g, cx, cy, t, leave);
    const gone = clamp(1 - leave * 2.5);
    g.globalAlpha = gone;
    paintWord(
      g,
      this.#word,
      cx - wordBox.width / 2,
      cy + 140 - wordBox.height / 2,
      (i) => ease((t - 2 - i * 0.09) / 0.45),
    );
    g.globalAlpha = 1;
    this.#mark(g, cx, cy + 184, gone * ease((t - 2.6) / 0.45));
    this.#status(g, cx, cy + 212, gone);
  }

  #mark(
    g: CanvasRenderingContext2D,
    cx: number,
    y: number,
    alpha: number,
  ): void {
    if (this.#tag === undefined || alpha <= 0) return;
    const text = this.#tag.toUpperCase();
    g.globalAlpha = alpha;
    g.font = '600 11px "Geist Mono", ui-monospace, monospace';
    const width = g.measureText(text).width + 20;
    g.fillStyle = "rgb(245 196 81 / 0.16)";
    roundRect(g, cx - width / 2, y - 11, width, 18);
    g.textAlign = "center";
    g.fillStyle = "#f5c451";
    g.fillText(text, cx, y + 2);
    g.textAlign = "start";
    g.globalAlpha = 1;
  }

  #field(
    g: CanvasRenderingContext2D,
    W: number,
    H: number,
    cx: number,
    cy: number,
    R: number,
    t: number,
    leave: number,
  ): void {
    if (R <= 0 || leave >= 1) return;
    for (let y = 2; y < H; y += 6) {
      for (let x = 2; x < W; x += 6) {
        const d = Math.hypot(x - cx, (y - cy) * 1.25);
        if (d > R + 30) continue;
        const glow = Math.max(0, 1 - d / 520) * 0.85;
        const ring = Math.max(0, 1 - Math.abs(d - R) / 34);
        const threshold =
          bayer[(((y / 6) | 0) % 4) * 4 + (((x / 6) | 0) % 4)] ?? 0;
        if (ring > threshold) {
          g.globalAlpha = (0.25 + ring * 0.6) * (1 - leave);
          g.fillStyle = "#9fb0ff";
        } else if (
          glow * (0.55 + 0.45 * Math.sin(t * 1.6 + d / 60)) >
          threshold + 0.25
        ) {
          g.globalAlpha = 0.22 * (1 - leave);
          g.fillStyle = "#5b74f0";
        } else continue;
        g.fillRect(x, y, 2, 2);
      }
    }
    g.globalAlpha = 1;
  }

  #cat(
    g: CanvasRenderingContext2D,
    cx: number,
    cy: number,
    t: number,
    leave: number,
  ): void {
    const U = 14;
    // It lands exactly on the title bar's cat, which stays.
    const scale = 1 - leave * (1 - dockUnit / U);
    const ox = cx + (this.#dock.x - cx) * leave;
    const oy =
      cy +
      (this.#dock.y - cy) * leave +
      (this.#reduced ? 0 : Math.sin(t * 2.2) * 2 * (1 - leave));
    const blink = !this.#reduced && t >= 2.2 && (t - 2.2) % 3.7 < 0.14;
    const ear = t > 2.9 && t < 3.08;
    const glint = (t - 1.75) / 0.55;
    for (const cell of this.#sprite.cells) {
      const dx = (cell.x + 0.5 - 8) * U;
      const dy = (cell.y + 0.5 - 6) * U;
      const band = glint - (cell.x + cell.y) / 26;
      const shown = clamp((t - 0.7 - (Math.hypot(dx, dy) / 150) * 0.6) / 0.5);
      const lifted = ear && cell.x <= 4 && cell.y <= 2;
      const size = U * scale;
      const x = ox + (dx - U / 2) * scale;
      const y = oy + (dy - U / 2) * scale;
      const draw = (top: number) =>
        this.#sprite.cell(g, cell, { x, y: top, size }, shown, blink);
      draw(lifted ? y - size : y);
      // The ear's lowest row also stays: the twitch must not open a gap.
      if (lifted && cell.y === 2) draw(y);
      if (band > 0 && band < 0.07 && shown >= 1) {
        g.globalAlpha = 0.3;
        g.fillStyle = "#dfe5ff";
        g.fillRect(x, y, size + 0.5, size + 0.5);
        g.globalAlpha = 1;
      }
    }
  }

  #status(
    g: CanvasRenderingContext2D,
    cx: number,
    y: number,
    alpha: number,
  ): void {
    const now = this.#time(performance.now());
    if (this.#statusAt === undefined || alpha <= 0 || this.#lines.length === 0)
      return;
    const since = now - this.#statusAt;
    const ready = this.#readyAt !== undefined;
    // Without knowing how long loading takes, the bar slows down as it nears the end.
    const k = ready ? 1 : 0.92 * (1 - Math.exp(-since / 1.6));
    const index = Math.min(this.#lines.length - 1, Math.floor(since / 0.9));
    const line = ready ? this.#readyLabel : (this.#lines[index] ?? "");
    g.globalAlpha = alpha * ease(since / 0.3);
    g.font = '500 12.5px "Geist Mono", ui-monospace, monospace';
    g.textAlign = "center";
    g.fillStyle = "#85858e";
    g.fillText(line, cx, y);
    const width = 220;
    g.fillStyle = "#26262b";
    roundRect(g, cx - width / 2, y + 16, width, 4);
    g.fillStyle = ready ? "#4ade80" : "#7b93ff";
    roundRect(g, cx - width / 2, y + 16, width * Math.max(0.06, k), 4);
    g.textAlign = "start";
    g.globalAlpha = 1;
  }
}
