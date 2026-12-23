import type { ProviderPreset } from "@felis/shared";
import type { ReactNode } from "react";
import { Dither } from "../kit/bits.tsx";
import { Icon } from "../kit/icon.tsx";
import { cn } from "../lib/cn.ts";
import { BrandLogo } from "../models/brand-logo.tsx";
import { providerBrand } from "../models/provider-brand.ts";
import { LineIcon } from "../ui/line-icon.tsx";

/** Rows of a settings page, one under the other in one frame. */
export const cardGrid = "m-box";

/** A frame of a settings page; a button when it opens something. */
export function SetCard({
  onOpen,
  label,
  className,
  children,
}: {
  /** Makes the whole card a button. */
  onOpen?: (() => void) | undefined;
  label?: string | undefined;
  className?: string | undefined;
  children: ReactNode;
}) {
  const shell = cn("m-pan m-stp", className);
  return onOpen ? (
    <button type="button" aria-label={label} onClick={onOpen} className={shell}>
      {children}
    </button>
  ) : (
    <div className={shell}>{children}</div>
  );
}

/** The top of a card: its face, its name and a line under it, then what sits at the right. */
export function CardTop({
  face,
  title,
  subtitle,
  aside,
}: {
  face: ReactNode;
  title: ReactNode;
  subtitle?: ReactNode;
  aside?: ReactNode;
}) {
  return (
    <span className="m-row">
      {face}
      <span className="m-tx">
        {title}
        {subtitle ? <p>{subtitle}</p> : null}
      </span>
      {aside}
    </span>
  );
}

/** The foot of a card: state, people, figures. */
export function CardFoot({ children }: { children: ReactNode }) {
  return <span className="m-stf">{children}</span>;
}

/** A line that adds something. */
export function AddTile({
  face,
  title,
  hint,
  onAdd,
  glow,
}: {
  face: ReactNode;
  title: string;
  hint: string;
  onAdd: () => void;
  /** The section whose place card lights this line up (see chat/glow.ts). */
  glow?: string | undefined;
}) {
  return (
    <button type="button" data-glow={glow} onClick={onAdd} className="m-row">
      {face}
      <span className="m-tx">
        {title}
        <p>{hint}</p>
      </span>
      <Icon name="plus" />
    </button>
  );
}

/** What a line is about, on its small square: a logo, or a few letters. */
export function Badge({
  size,
  children,
}: {
  size?: number;
  children: ReactNode;
}) {
  return (
    <span
      aria-hidden="true"
      className="m-ic"
      style={size === undefined ? undefined : { width: size, height: size }}
    >
      {children}
    </span>
  );
}

/** A provider's logo, or its first letter when it has none. */
export function ProviderBadge({
  preset,
  size,
}: {
  preset: ProviderPreset;
  size?: number;
}) {
  const { brand, label } = providerBrand(preset);
  return (
    <Badge {...(size === undefined ? {} : { size })}>
      {brand === null ? (
        label.charAt(0).toUpperCase()
      ) : (
        <BrandLogo brand={brand} />
      )}
    </Badge>
  );
}

const cells = Array.from({ length: 14 }, (_, index) => index);

/** Fourteen small bars, filled up to the ratio. */
export function GaugeBars({
  ratio,
  calm = false,
}: {
  ratio: number;
  /** A share, not a limit: full is no warning. */
  calm?: boolean;
}) {
  return (
    <span
      aria-hidden="true"
      className={cn("m-gau", !calm && ratio > 0.75 && "m-hi")}
    >
      {cells.map((cell) => (
        <i key={cell} className={cell < ratio * 14 ? "m-f" : undefined} />
      ))}
    </span>
  );
}

/** What a gauge measures, a hint, the bars and the figure. */
export function Gauge({
  label,
  hint,
  figure,
  ratio,
}: {
  label: ReactNode;
  hint?: ReactNode;
  figure: string;
  /** From 0 to 1; near the end it turns to a warning. */
  ratio: number;
}) {
  return (
    <span className="m-row">
      <span className="m-tx">
        {label}
        {hint ? <p>{hint}</p> : null}
      </span>
      <GaugeBars ratio={ratio} />
      <b className="m-gv">{figure}</b>
    </span>
  );
}

/** The heading of a group on a page: its name, a figure or hint, an action at the right. */
export function GroupHead({
  title,
  meta,
  action,
}: {
  title: ReactNode;
  meta?: ReactNode;
  action?: ReactNode;
}) {
  return (
    <div className="m-sub m-stgr">
      <h2>{title}</h2>
      {meta === undefined || meta === null ? null : <small>{meta}</small>}
      {action}
    </div>
  );
}

/** What a list shows while it is empty: its icon in a soft dither, and a sentence. */
export function EmptyState({
  icon,
  text,
  className,
}: {
  /** A 24×24 line path, as in manage/icons.ts. */
  icon: string;
  text: string;
  className?: string | undefined;
}) {
  return (
    <div className={cn("m-pan m-nil", className)}>
      <Dither />
      <LineIcon d={icon} />
      <p>{text}</p>
    </div>
  );
}
