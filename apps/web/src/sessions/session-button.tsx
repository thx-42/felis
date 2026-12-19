import type { ButtonHTMLAttributes } from "react";
import { cn } from "../lib/cn.ts";
import { Glyph, type GlyphName } from "../shell/glyphs.tsx";

export function SessionButton({
  icon,
  hint,
  className,
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & {
  icon: GlyphName;
  hint: string;
}) {
  return (
    <button
      type="button"
      aria-description={hint}
      className={cn(
        "icon-btn group/session relative size-9 flex-none aria-pressed:bg-hover aria-pressed:text-ink disabled:opacity-50",
        className,
      )}
      {...props}
    >
      <Glyph name={icon} className="size-5" />
      <span
        aria-hidden="true"
        className="pointer-events-none absolute top-full left-1/2 z-50 mt-2 hidden w-max max-w-64 -translate-x-1/2 rounded-sm border border-line bg-raised px-2.5 py-1.5 text-xs font-medium text-ink shadow-lg group-hover/session:block group-focus-visible/session:block"
      >
        {hint}
      </span>
    </button>
  );
}
