import type { ReactNode } from "react";
import { Dither, IconTile } from "../kit/bits.tsx";
import { skin } from "../kit/hue.ts";
import type { IconName } from "../kit/icon.tsx";
import { cn } from "../lib/cn.ts";
import { errorText } from "../settings/errors.ts";

/** What an agent proposes in the thread: a face or an icon, a title, one line why, then the rest. */
export function CardPan({
  icon,
  lead,
  title,
  text,
  hue,
  wide = false,
  plain = false,
  busy = false,
  label,
  className,
  children,
}: {
  icon?: IconName;
  /** Instead of the icon: a face, a service's logo. */
  lead?: ReactNode;
  title?: ReactNode;
  text?: ReactNode;
  hue?: number | undefined;
  wide?: boolean;
  /** An interface: its content alone, on a bare ground. */
  plain?: boolean;
  busy?: boolean;
  label?: string;
  className?: string;
  children?: ReactNode;
}) {
  return (
    <section
      aria-label={label}
      aria-busy={busy || undefined}
      className={cn("m-pan m-cpn", wide && "m-wide", className)}
      style={skin({ h: hue })}
    >
      {plain ? null : <Dither />}
      {title === undefined ? null : (
        <div className="m-flx">
          {lead ?? (icon ? <IconTile name={icon} /> : null)}
          <h3 className="m-gr">{title}</h3>
        </div>
      )}
      {text ? <p>{text}</p> : null}
      {children}
    </section>
  );
}

/** What went wrong with a card, over its keys. */
export function CardError({ error }: { error: unknown }) {
  if (!error) return null;
  return (
    <p role="alert" className="text-danger!">
      {errorText(error)}
    </p>
  );
}

/** A card that has been answered: one quiet line in its place. */
export function CardDone({ children }: { children: ReactNode }) {
  return (
    <p role="status" className="m-cdone">
      {children}
    </p>
  );
}
