import { type ReactNode, useState } from "react";
import { cn } from "../lib/cn.ts";
import { RowButton } from "./row.tsx";

/** A line of a frame that unfolds what it holds, on the spot. */
export function Fold({
  lead,
  title,
  text,
  aside,
  glow,
  startOpen = false,
  children,
}: {
  lead?: ReactNode;
  title: ReactNode;
  text?: ReactNode;
  /** Before the chevron: usually a pill. */
  aside?: ReactNode;
  glow?: string | undefined;
  startOpen?: boolean;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(startOpen);
  return (
    <div className={cn("m-itm", open && "m-op")} data-glow={glow}>
      <RowButton
        lead={lead}
        title={title}
        text={text}
        aside={aside}
        expanded={open}
        onClick={() => setOpen(!open)}
      />
      {open ? <div className="m-sbr">{children}</div> : null}
    </div>
  );
}
