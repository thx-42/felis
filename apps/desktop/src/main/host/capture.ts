import { type Display, desktopCapturer, screen } from "electron";
import type { Bounds } from "./frontmost.ts";

/** The model reads screenshots at most this wide (D-198). */
const maxWidth = 1280;

const captureError =
  "The screen could not be captured: allow felis in System Settings › Privacy & Security › Screen Recording.";

/** How a screenshot's pixels map back to screen points. */
export type Frame = {
  x: number;
  y: number;
  scale: number;
  /** The screenshot's width in pixels: input coordinates stay inside it. */
  width: number;
  height: number;
};

export type Shot = { png: string; width: number; height: number; frame: Frame };

/** The part of `area` that lies on `display`, in screen points. */
function clampToDisplay(display: Display, area: Bounds | undefined): Bounds {
  const bounds = display.bounds;
  const region = area ?? bounds;
  const x = Math.max(region.x, bounds.x);
  const y = Math.max(region.y, bounds.y);
  const right = Math.min(region.x + region.width, bounds.x + bounds.width);
  const bottom = Math.min(region.y + region.height, bounds.y + bounds.height);
  return {
    x,
    y,
    width: Math.max(0, right - x),
    height: Math.max(0, bottom - y),
  };
}

/** The crop of `region` inside `thumbnail`, in pixels, or empty if off it. */
function cropOf(
  display: Display,
  region: Bounds,
  thumbnail: { width: number; height: number },
) {
  const factor = display.scaleFactor;
  const left = Math.max(
    0,
    Math.min(
      Math.round((region.x - display.bounds.x) * factor),
      thumbnail.width,
    ),
  );
  const top = Math.max(
    0,
    Math.min(
      Math.round((region.y - display.bounds.y) * factor),
      thumbnail.height,
    ),
  );
  return {
    x: left,
    y: top,
    width: Math.min(
      Math.max(0, Math.round(region.width * factor)),
      thumbnail.width - left,
    ),
    height: Math.min(
      Math.max(0, Math.round(region.height * factor)),
      thumbnail.height - top,
    ),
  };
}

/** The main display, or the display `area` covers, only the part `area` covers. */
export async function captureScreen(area?: Bounds): Promise<Shot> {
  const display = area
    ? screen.getDisplayMatching(area)
    : screen.getPrimaryDisplay();
  const factor = display.scaleFactor;
  const sources = await desktopCapturer.getSources({
    types: ["screen"],
    thumbnailSize: {
      width: Math.max(1, Math.round(display.bounds.width * factor)),
      height: Math.max(1, Math.round(display.bounds.height * factor)),
    },
  });
  const source =
    sources.find((candidate) => candidate.display_id === String(display.id)) ??
    (sources.length === 1 ? sources[0] : undefined);
  if (source === undefined || source.thumbnail.isEmpty()) {
    throw new Error(captureError);
  }
  const region = clampToDisplay(display, area);
  const crop = cropOf(display, region, source.thumbnail.getSize());
  if (
    region.width <= 0 ||
    region.height <= 0 ||
    crop.width <= 0 ||
    crop.height <= 0
  ) {
    throw new Error(
      "The window area is outside every screen: take the screenshot again.",
    );
  }
  const cropped = source.thumbnail.crop(crop);
  if (cropped.isEmpty()) {
    throw new Error("The window area is empty: take the screenshot again.");
  }
  const width = Math.min(maxWidth, cropped.getSize().width);
  const image = cropped.resize({ width, quality: "good" });
  const size = image.getSize();
  if (size.width <= 0 || size.height <= 0) {
    throw new Error("The window area is empty: take the screenshot again.");
  }
  return {
    png: image.toPNG().toString("base64"),
    width: size.width,
    height: size.height,
    frame: {
      x: region.x,
      y: region.y,
      scale: region.width / size.width,
      width: size.width,
      height: size.height,
    },
  };
}

/** A point of the screenshot, in screen points. */
export function toScreen(frame: Frame, x: number, y: number) {
  return {
    x: Math.round(frame.x + x * frame.scale),
    y: Math.round(frame.y + y * frame.scale),
  };
}
