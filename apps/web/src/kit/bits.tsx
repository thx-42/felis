import { type CSSProperties, type ReactNode, useState } from "react";
import { cn } from "../lib/cn.ts";
import { Icon, type IconName } from "./icon.tsx";

/** A dithered wash of the nearest `--h`, behind the content of a positioned block. */
export function Dither({
  className,
  style,
}: {
  className?: string;
  style?: CSSProperties;
}) {
  return (
    <span
      aria-hidden="true"
      className={cn("m-dith", className)}
      style={style}
    />
  );
}

/** Each pixel breathes at its own pace and phase, so the grid never visibly repeats. */
function randomCells() {
  return Array.from({ length: 16 }, (_, index) => ({
    key: `cell-${index}`,
    style: {
      animationDuration: `${(0.7 + Math.random() * 1.3).toFixed(2)}s`,
      animationDelay: `-${(Math.random() * 2).toFixed(2)}s`,
    },
  }));
}

/** At work: a 4×4 grid of pixels lighting up at random (D-147). */
export function Pix() {
  const [cells] = useState(randomCells);
  return (
    <span className="m-pix" aria-hidden="true">
      {cells.map((cell) => (
        <s key={cell.key} style={cell.style} />
      ))}
    </span>
  );
}

export type Tone = "plain" | "good" | "ask" | "accent";
const tones = { plain: "", good: "m-g", ask: "m-q", accent: "m-a" } as const;

/** A short state beside a name: « Sure », « 72 % », « Working ». */
export function Pill({
  tone = "plain",
  children,
}: {
  tone?: Tone;
  children: ReactNode;
}) {
  return <span className={cn("m-pc2", tones[tone])}>{children}</span>;
}

/** An icon on its small square. */
export function IconTile({ name }: { name: IconName }) {
  return (
    <span className="m-ic">
      <Icon name={name} />
    </span>
  );
}

/** A button that is only an icon, with its name for a screen reader. */
export function IconButton({
  name,
  label,
  on,
  className,
  disabled,
  onClick,
}: {
  name: IconName;
  label: string;
  on?: boolean;
  className?: string;
  disabled?: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      className={cn(className ?? "m-ig", on && "m-on")}
      aria-label={label}
      title={label}
      aria-pressed={on}
      disabled={disabled}
      onClick={onClick}
    >
      <Icon name={name} />
    </button>
  );
}

/** Rounded surface with a thin line, holding rows. */
export function Box({
  title,
  className,
  children,
}: {
  title?: ReactNode;
  className?: string;
  children: ReactNode;
}) {
  return (
    <>
      {title === undefined ? null : <h3 className="m-sub">{title}</h3>}
      <div className={cn("m-box", className)}>{children}</div>
    </>
  );
}
