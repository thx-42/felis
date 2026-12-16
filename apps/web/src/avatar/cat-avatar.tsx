import type { AgentAppearance } from "@felis/shared";
import { type CSSProperties, useEffect, useRef } from "react";
import { type CatKind, catPeriods, defaultAppearance, drawCat } from "./cat.ts";
import { trackGaze } from "./cat-gaze-interaction.ts";
import type { Shape } from "./cat-shapes.ts";
import "./cat.css";

function Shapes({ shapes }: { shapes: Shape[] }) {
  return shapes.map((shape) => (
    <path
      key={`${shape.fill}${shape.d}`}
      fill={shape.fill}
      d={shape.d}
      opacity={shape.opacity}
      shapeRendering={shape.smooth ? "geometricPrecision" : undefined}
    />
  ));
}

export function CatAvatar({
  seed,
  kind,
  appearance,
  size = 24,
  writing = false,
  still = false,
  mood,
}: {
  seed: string;
  kind: CatKind;
  appearance?: AgentAppearance;
  size?: number;
  writing?: boolean;
  /** No blinking: for the many small previews of a picker. */
  still?: boolean;
  /** What the cat is doing right now, over the mood it chose. */
  mood?: AgentAppearance["mood"] | undefined;
}) {
  const own = appearance ?? defaultAppearance(seed, kind);
  const drawing = drawCat(mood === undefined ? own : { ...own, mood });
  const periods = catPeriods(seed);
  const ref = useRef<SVGSVGElement>(null);
  const active = !still && drawing.pupils.length > 0;
  useEffect(() => {
    if (active && ref.current) return trackGaze(ref.current, own.style);
  }, [active, own.style]);
  const style = {
    "--blink-period": `${periods.blink}ms`,
    "--ear-period": `${periods.ear}ms`,
    "--cat-delay": `${periods.delay}ms`,
  } as CSSProperties;

  return (
    <svg
      className={["cat", writing && "is-writing", still && "is-still"]
        .filter(Boolean)
        .join(" ")}
      ref={ref}
      style={style}
      xmlns="http://www.w3.org/2000/svg"
      width={size}
      height={size}
      viewBox="-1 -2.75 18 18"
      shapeRendering="crispEdges"
      aria-hidden="true"
    >
      <Shapes shapes={drawing.head} />
      <g className="cat-ear">
        <Shapes shapes={drawing.ear} />
      </g>
      <g className="cat-eyes">
        <Shapes shapes={drawing.eyes} />
        <g className="cat-gaze">
          <Shapes shapes={drawing.pupils} />
        </g>
      </g>
      <Shapes shapes={drawing.face} />
      <Shapes shapes={drawing.accessories} />
    </svg>
  );
}
