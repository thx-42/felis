import { type PointerEvent, type ReactNode, useRef, useState } from "react";

export type Tip = {
  show: (event: PointerEvent, text: string) => void;
  hide: () => void;
};

/** A chart's box: hands out `show` and `hide` for hovers, and draws the tooltip. */
export function ChartFrame({
  children,
  className,
}: {
  children: (tip: Tip) => ReactNode;
  className?: string;
}) {
  const root = useRef<HTMLDivElement>(null);
  const [shown, setShown] = useState<{
    x: number;
    y: number;
    text: string;
  } | null>(null);
  const tip: Tip = {
    show(event, text) {
      const box = root.current?.getBoundingClientRect();
      if (box === undefined) return;
      setShown({
        x: event.clientX - box.left,
        y: event.clientY - box.top,
        text,
      });
    },
    hide: () => setShown(null),
  };
  return (
    <div ref={root} className={`relative ${className ?? ""}`}>
      {children(tip)}
      {shown === null ? null : (
        <div
          role="status"
          style={{ left: shown.x + 12, top: shown.y - 36 }}
          className="pointer-events-none absolute z-10 whitespace-nowrap pop px-2.5 py-1.5 text-xs"
        >
          {shown.text}
        </div>
      )}
    </div>
  );
}
