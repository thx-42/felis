import { type PointerEvent, useState } from "react";
import type { BoardData } from "./board-node.tsx";
import { type Point, smoothPath } from "./pencil-path.ts";

/** Where the pointer is, in the board's own pixels whatever the zoom. */
function pointOn(event: PointerEvent<SVGSVGElement>, width: number): Point {
  const box = event.currentTarget.getBoundingClientRect();
  const scale = box.width / width;
  return {
    x: (event.clientX - box.left) / scale,
    y: (event.clientY - box.top) / scale,
  };
}

/**
 * The pencil over a board: a line follows the pointer while it is down,
 * then is handed over in the board's pixels, to be saved as an element.
 */
export function PencilLayer({ data }: { data: BoardData }) {
  const [points, setPoints] = useState<Point[] | undefined>(undefined);
  if (!data.editable || data.tool !== "pencil") return null;
  const { w, h } = data;
  return (
    <svg
      className="nodrag nopan absolute inset-0 cursor-crosshair touch-none"
      style={{ color: "var(--accent)" }}
      width={w}
      height={h}
      viewBox={`0 0 ${w} ${h}`}
      aria-hidden="true"
      onPointerDown={(event) => {
        event.currentTarget.setPointerCapture(event.pointerId);
        setPoints([pointOn(event, w)]);
      }}
      onPointerMove={(event) => {
        if (points) setPoints([...points, pointOn(event, w)]);
      }}
      onPointerUp={() => {
        if (points) data.onDraw(data.file, points);
        setPoints(undefined);
      }}
      onPointerCancel={() => setPoints(undefined)}
    >
      {points ? (
        <path
          d={smoothPath(points)}
          fill="none"
          stroke="currentColor"
          strokeWidth={3}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      ) : null}
    </svg>
  );
}
