import { renderSVG } from "uqr";
import { cn } from "../../lib/cn.ts";

/** A QR code drawn by uqr, on a light square that scanners read in both themes. */
export function QrCode({
  value,
  label,
  className,
}: {
  value: string;
  label: string;
  className?: string;
}) {
  const source = `data:image/svg+xml;utf8,${encodeURIComponent(renderSVG(value))}`;
  return (
    <img
      src={source}
      alt={label}
      className={cn(
        "size-[168px] flex-none rounded-xl bg-white p-[8px]",
        className,
      )}
    />
  );
}
