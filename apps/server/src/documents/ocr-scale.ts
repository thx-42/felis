import { createCanvas, loadImage } from "@napi-rs/canvas";

/** About 230 dots per inch on an A4 page: what the engine reads well. */
const TARGET_SIDE = 2700;
const MAX_FACTOR = 2;
/** Below this gain the image is left as it is. */
const MIN_FACTOR = 1.2;

/**
 * A scan at 100 dots per inch loses a third of its words; drawn twice as large it
 * loses few. Null when the image is to be read as it is: large enough, or one
 * that cannot be drawn, which the engine then says itself what is wrong with.
 */
export async function enlarged(bytes: Uint8Array): Promise<Buffer | null> {
  const image = await loadImage(Buffer.from(bytes)).catch(() => null);
  if (!image?.width || !image.height) return null;
  const factor = Math.min(
    MAX_FACTOR,
    TARGET_SIDE / Math.max(image.width, image.height),
  );
  if (factor < MIN_FACTOR) return null;
  const canvas = createCanvas(
    Math.round(image.width * factor),
    Math.round(image.height * factor),
  );
  const context = canvas.getContext("2d");
  context.imageSmoothingQuality = "high";
  context.drawImage(image, 0, 0, canvas.width, canvas.height);
  return canvas.encode("png");
}
