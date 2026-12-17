import type { AgentAppearance } from "@felis/shared";
import { type CSSProperties, useEffect, useRef } from "react";
import {
  type CatDrawing,
  type CatKind,
  catLayers,
  catPeriods,
  defaultAppearance,
  drawCat,
} from "./cat.ts";
import { trackGaze } from "./cat-gaze-interaction.ts";
import type { Shape } from "./cat-shapes.ts";
import "./cat.css";

function Shapes({ shapes }: { shapes: Shape[] }) {
  return shapes.map((shape) => (
    <path key={`${shape.fill}${shape.d}`} fill={shape.fill} d={shape.d} />
  ));
}

type CatOptions = {
  size?: number;
  writing?: boolean;
  /** No blinking: for the many small previews of a picker. */
  still?: boolean;
  /** What the cat is doing right now, over the mood it chose. */
  mood?: AgentAppearance["mood"] | undefined;
};

type CatProps = CatOptions & {
  seed: string;
  kind: CatKind;
  appearance?: AgentAppearance | null | undefined;
};

export function AgentCat({
  agent,
  ...options
}: CatOptions & {
  agent: { handle: string; appearance?: AgentAppearance | null | undefined };
}) {
  return (
    <CatAvatar
      {...options}
      seed={agent.handle}
      kind="agent"
      appearance={agent.appearance}
    />
  );
}

export function CatPreview({
  appearance,
  size,
}: {
  appearance: AgentAppearance;
  size: number;
}) {
  return (
    <CatAvatar
      seed="preview"
      kind="agent"
      appearance={appearance}
      size={size}
      still
    />
  );
}

export function CatAvatar({
  seed,
  kind,
  appearance,
  size = 24,
  writing = false,
  still = false,
  mood,
}: CatProps) {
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
      className={[
        "cat",
        writing && "is-writing",
        still && "is-still",
        own.style === "classic" &&
          (mood ?? own.mood) === "focused" &&
          "is-focused",
      ]
        .filter(Boolean)
        .join(" ")}
      ref={ref}
      style={style}
      xmlns="http://www.w3.org/2000/svg"
      width={size}
      height={size}
      viewBox="0 -1.5 16 16"
      shapeRendering="crispEdges"
      aria-hidden="true"
    >
      <CatArtwork drawing={drawing} />
    </svg>
  );
}

function CatArtwork({ drawing }: { drawing: CatDrawing }) {
  return (
    <>
      {catLayers(drawing).map((layer) => {
        if (layer.name === "eyes")
          return (
            <g key={layer.name} className="cat-eyes">
              <Shapes shapes={layer.shapes} />
              <g className="cat-gaze">
                <Shapes shapes={layer.gaze} />
              </g>
            </g>
          );
        if (layer.name === "ear")
          return (
            <g key={layer.name} className="cat-ear">
              <Shapes shapes={layer.shapes} />
            </g>
          );
        return <Shapes key={layer.name} shapes={layer.shapes} />;
      })}
    </>
  );
}
