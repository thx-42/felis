import type { Frame } from "./frame.ts";

export type Size = { width: number; height: number };

/**
 * The landscape has large pixels, and the cats are as fine as the screen: it is
 * painted apart, then enlarged under them.
 */
export class Layers {
  readonly #canvas: HTMLCanvasElement;
  readonly #pixel: (size: Size) => number;
  readonly #front: CanvasRenderingContext2D;
  readonly back: CanvasRenderingContext2D;

  /** `pixel`: how many CSS pixels one of the landscape's takes. */
  constructor(canvas: HTMLCanvasElement, pixel: (size: Size) => number) {
    const front = canvas.getContext("2d");
    const back = document
      .createElement("canvas")
      .getContext("2d", { willReadFrequently: true });
    if (front === null || back === null) {
      throw new Error("This page cannot draw");
    }
    this.#canvas = canvas;
    this.#pixel = pixel;
    this.#front = front;
    this.back = back;
  }

  get #unit(): number {
    const { clientWidth: width, clientHeight: height } = this.#canvas;
    return this.#pixel({ width, height });
  }

  /** In the landscape's pixels. */
  get size(): Size {
    const { clientWidth, clientHeight } = this.#canvas;
    return {
      width: Math.ceil(clientWidth / this.#unit),
      height: Math.ceil(clientHeight / this.#unit),
    };
  }

  /** Follows the window, and says how many screen pixels one of them takes. */
  fit({ width, height }: Size): number {
    const scale = Math.max(1, Math.round(this.#unit * devicePixelRatio));
    for (const [canvas, by] of [
      [this.back.canvas, 1],
      [this.#canvas, scale],
    ] as const) {
      if (canvas.width === width * by && canvas.height === height * by)
        continue;
      canvas.width = width * by;
      canvas.height = height * by;
    }
    return scale;
  }

  /** Shows the landscape, and gives what to draw over it with. */
  show(frame: Frame): Frame {
    const g = this.#front;
    const { width, height, scale } = frame;
    g.setTransform(scale, 0, 0, scale, 0, 0);
    g.clearRect(0, 0, width, height);
    g.imageSmoothingEnabled = false;
    g.drawImage(this.back.canvas, 0, 0);
    g.imageSmoothingEnabled = true;
    return { ...frame, g };
  }
}
