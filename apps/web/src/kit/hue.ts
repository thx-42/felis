import type { CSSProperties } from "react";

/** A CSS colour's hue in OKLCH, which is all the skin takes from a workspace's colour. */
export function hueOf(hex: string | undefined, fallback = 270): number {
  const parts = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex ?? "");
  if (parts === null) return fallback;
  const [r = 0, g = 0, b = 0] = parts.slice(1).map((part) => {
    const value = Number.parseInt(part, 16) / 255;
    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  });
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  const x = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s;
  const y = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;
  if (Math.hypot(x, y) < 0.01) return fallback;
  return Math.round((Math.atan2(y, x) * 180) / Math.PI + 360) % 360;
}

/** Sets the skin's own variables: `--h` the hue, `--s` a face's size. */
export function skin(values: {
  h?: number | undefined;
  s?: number | undefined;
}): CSSProperties {
  return {
    ...(values.h === undefined ? {} : { "--h": values.h }),
    ...(values.s === undefined ? {} : { "--s": `${values.s}px` }),
  } as CSSProperties;
}
