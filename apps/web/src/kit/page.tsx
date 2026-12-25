import type { ReactNode } from "react";
import { cn } from "../lib/cn.ts";
import { Dither } from "./bits.tsx";
import { useDesktop } from "./device.ts";
import { skin } from "./hue.ts";

/** The big title of a page, what it is for, and its main button. */
export function PageHead({
  title,
  text,
  action,
}: {
  title: ReactNode;
  text?: ReactNode;
  action?: ReactNode;
}) {
  return (
    <div className="m-big">
      <div className="min-w-0 flex-1">
        <h1>{title}</h1>
        {text ? <p>{text}</p> : null}
      </div>
      {action}
    </div>
  );
}

/** One of the main screens: the woven banner on a phone, then a body that scrolls. */
export function Page({
  hue,
  mast,
  className,
  children,
}: {
  hue?: number | undefined;
  /** The phone's top line: the space and oneself. */
  mast?: ReactNode;
  className?: string;
  children: ReactNode;
}) {
  const desktop = useDesktop();
  return (
    <div className="m-scr" style={skin({ h: hue })}>
      {desktop ? null : (
        <>
          <div className="m-ban">
            <Dither />
          </div>
          {mast}
        </>
      )}
      <div className={cn("m-body", className)}>{children}</div>
    </div>
  );
}
