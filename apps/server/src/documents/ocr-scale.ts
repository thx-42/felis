import { createCanvas, type Image, loadImage } from "@napi-rs/canvas";
import { imageSize } from "image-size";
import { AppError } from "../errors.ts";

/** About 230 dots per inch on an A4 page: what the engine reads well. */
const TARGET_SIDE = 2700;
const MAX_FACTOR = 2;
/** Below this gain the image is left as it is. */
const MIN_FACTOR = 1.2;

/** An A3 page at 600 dots per inch, and some: four bytes each once decoded. */
const MAX_PIXELS = 100_000_000;

/** The size its header declares: a few kilobytes can decode to gigabytes. */
function declaredSize(bytes: Uint8Array) {
  try {
    return imageSize(bytes);
  } catch {
    return undefined;
  }
}

function declaredSide(bytes: Uint8Array): number {
  const size = declaredSize(bytes);
  return size ? Math.max(size.width, size.height) : Number.POSITIVE_INFINITY;
}

/** Refuses an image whose pixels would fill the memory, before decoding it. */
export function assertDecodable(bytes: Uint8Array): void {
  const size = declaredSize(bytes);
  if (size && size.width * size.height > MAX_PIXELS) {
    throw new AppError(
      "DOCUMENT_UNREADABLE",
      "library:errors.documentUnreadable",
    );
  }
}

/**
 * A scan at 100 dots per inch loses a third of its words; drawn twice as large it
 * loses few. Null when the image is to be read as it is: large enough, or one
 * that cannot be drawn, which the engine then says itself what is wrong with.
 */
export async function enlarged(
  bytes: Uint8Array,
  decode: (bytes: Buffer) => Promise<Image> = loadImage,
): Promise<Buffer | null> {
  if (TARGET_SIDE / declaredSide(bytes) < MIN_FACTOR) return null;
  const image = await decode(Buffer.from(bytes)).catch(() => null);
  if (!image?.width || !image.height) return null;
  const factor = Math.min(
    MAX_FACTOR,
    TARGET_SIDE / Math.max(image.width, image.height),
  );
  const canvas = createCanvas(
    Math.round(image.width * factor),
    Math.round(image.height * factor),
  );
  const context = canvas.getContext("2d");
  context.imageSmoothingQuality = "high";
  context.drawImage(image, 0, 0, canvas.width, canvas.height);
  return canvas.encode("png");
}
