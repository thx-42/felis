import { type CSSProperties, useState } from "react";

/** Each pixel breathes at its own pace and phase, so the grid never visibly repeats. */
function randomCells(): CSSProperties[] {
  return Array.from({ length: 16 }, () => ({
    animationDuration: `${(0.7 + Math.random() * 1.3).toFixed(2)}s`,
    animationDelay: `-${(Math.random() * 2).toFixed(2)}s`,
  }));
}

/** The working state: a 4×4 grid of pixels lighting up at random (D-147). */
export function PixLoader() {
  const [cells] = useState(randomCells);
  return (
    <span className="pix flex-none" aria-hidden="true">
      {cells.map((style, index) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: fixed 4×4 grid, never reordered
        <i key={index} style={style} />
      ))}
    </span>
  );
}
