import type { ProviderPreset } from "@felis/shared";
import type { CSSProperties, ReactNode } from "react";
import { cn } from "../lib/cn.ts";
import { BrandLogo } from "../models/brand-logo.tsx";
import { providerBrand } from "../models/provider-brand.ts";
import { DitherCorner } from "../ui/dither-corner.tsx";
import { LineIcon } from "../ui/line-icon.tsx";

/** Cards of a settings page: three across, two on a tablet, one on a phone. */
export const cardGrid = "grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3";

/** A card of a settings page, as in the Gateway: tinted in dither when `tint` is set. */
export function SetCard({
  tint,
  onOpen,
  label,
  dashed,
  className,
  children,
}: {
  tint?: string | undefined;
  /** Makes the whole card a button. */
  onOpen?: (() => void) | undefined;
  label?: string | undefined;
  dashed?: boolean | undefined;
  className?: string | undefined;
  children: ReactNode;
}) {
  const shell = cn(
    "relative flex min-h-[150px] flex-col gap-3.5 overflow-hidden rounded-lg border p-4 text-left text-ink",
    dashed
      ? "border-dashed border-line-2 bg-transparent"
      : "border-line bg-surface",
    onOpen && "cursor-pointer hover:border-line-2 hover:bg-hover",
    className,
  );
  const inner = (
    <>
      {tint ? (
        <span
          aria-hidden="true"
          className="fade fade-down pointer-events-none opacity-10"
          style={{ "--fade": tint } as CSSProperties}
        />
      ) : null}
      {children}
    </>
  );
  return onOpen ? (
    <button type="button" aria-label={label} onClick={onOpen} className={shell}>
      {inner}
    </button>
  ) : (
    <div className={shell}>{inner}</div>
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
    <span className="relative flex items-center gap-3">
      {face}
      <span className="flex min-w-0 flex-1 flex-col">
        <strong className="truncate text-[15px] font-semibold">{title}</strong>
        {subtitle ? (
          <span className="truncate text-[13px] text-ink-3">{subtitle}</span>
        ) : null}
      </span>
      {aside}
    </span>
  );
}

/** The foot of a card: state, people, figures. */
export function CardFoot({ children }: { children: ReactNode }) {
  return (
    <span className="relative mt-auto flex min-w-0 items-center gap-2 text-[13px] text-ink-2">
      {children}
    </span>
  );
}

/** A dashed tile that adds something. */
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
  /** The section whose place card lights this tile up (see chat/glow.ts). */
  glow?: string | undefined;
}) {
  return (
    <button
      type="button"
      data-glow={glow}
      onClick={onAdd}
      className="flex items-center gap-3 rounded-md border border-dashed border-line-2 px-3.5 py-3 text-left text-ink hover:bg-surface"
    >
      {face}
      <span className="flex min-w-0 flex-1 flex-col">
        <strong className="font-semibold">{title}</strong>
        <span className="truncate text-[13px] text-ink-3">{hint}</span>
      </span>
      <svg
        viewBox="0 0 24 24"
        aria-hidden="true"
        className="size-4 flex-none text-ink-3"
        fill="none"
        stroke="currentColor"
        strokeWidth={1.7}
        strokeLinecap="round"
      >
        <path d="M12 5v14M5 12h14" />
      </svg>
    </button>
  );
}

/** A square face tinted by a colour: a provider's logo, or a few letters. */
export function Badge({
  color,
  size = 40,
  children,
}: {
  color: string;
  size?: number;
  children: ReactNode;
}) {
  return (
    <span
      aria-hidden="true"
      className="relative grid flex-none place-items-center font-bold tracking-[-0.03em]"
      style={{
        width: size,
        height: size,
        borderRadius: Math.round(size * 0.28),
        fontSize: size * 0.45,
        color,
        background: `color-mix(in oklab, ${color} 17%, var(--surface))`,
      }}
    >
      {children}
    </span>
  );
}

/** A provider's logo on its colour, or its first letter when it has none. */
export function ProviderBadge({
  preset,
  color,
  size,
}: {
  preset: ProviderPreset;
  color: string;
  size?: number;
}) {
  const { brand, label } = providerBrand(preset);
  return (
    <Badge color={color} size={size ?? 40}>
      {brand === null ? (
        label.charAt(0).toUpperCase()
      ) : (
        <span className="text-ink">
          <BrandLogo brand={brand} />
        </span>
      )}
    </Badge>
  );
}

/** A thin gauge: what it measures, a hint, the figure, the bar. */
export function Gauge({
  label,
  hint,
  figure,
  ratio,
  color,
}: {
  label: string;
  hint?: string | undefined;
  figure: string;
  /** From 0 to 1; past 0.8 it turns to a warning. */
  ratio: number;
  color?: string | undefined;
}) {
  const hot = ratio > 0.8;
  return (
    <span className="relative flex flex-col gap-1.5">
      <span className="flex items-baseline gap-2 text-[13px]">
        <span className="font-medium">{label}</span>
        {hint ? (
          <span className="truncate text-xs text-ink-3">{hint}</span>
        ) : null}
        <span className="num ml-auto">{figure}</span>
      </span>
      <span className="bar">
        <i
          style={{
            width: `${Math.min(100, Math.max(0, ratio * 100))}%`,
            background: hot ? "var(--warn)" : (color ?? undefined),
          }}
        />
      </span>
    </span>
  );
}

/** The heading of a group on a page: its name, a figure or hint, an action at the right. */
export function GroupHead({
  title,
  meta,
  action,
}: {
  title: string;
  meta?: ReactNode;
  action?: ReactNode;
}) {
  return (
    <div className="mb-2 flex min-h-[30px] flex-wrap items-center gap-2.5">
      <h2 className="text-sm font-semibold">{title}</h2>
      {meta ? <span className="text-[13px] text-ink-3">{meta}</span> : null}
      {action ? <span className="ml-auto">{action}</span> : null}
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
    <div
      className={cn(
        "relative flex flex-col items-center gap-3 overflow-hidden rounded-lg border border-dashed border-line-2 px-6 py-8 text-center",
        className,
      )}
    >
      <DitherCorner />
      <span className="relative grid size-11 place-items-center rounded-full border border-line bg-surface text-ink-3">
        <LineIcon d={icon} />
      </span>
      <p className="t2 relative max-w-[420px] text-sm text-balance">{text}</p>
    </div>
  );
}
