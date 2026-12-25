import type { ReactNode } from "react";
import { cn } from "../lib/cn.ts";
import { MainAgentFace } from "../shell/main-agent-face.tsx";
import { Dither } from "./bits.tsx";
import { useDesktop } from "./device.ts";
import { skin } from "./hue.ts";

/**
 * A piece of work that takes the whole window: a goal, a project, a creation. The list and the
 * phone's bar step aside; the round button leads back.
 */
export function Studio({
  hue,
  back,
  title,
  actions,
  className,
  plain = true,
  foot,
  children,
}: {
  hue: number;
  /** A round link or button (`m-round`), back to where it was opened. */
  back: ReactNode;
  title: ReactNode;
  actions?: ReactNode;
  className?: string;
  /** A tool of work: little colour, a line above the foot. */
  plain?: boolean;
  foot?: ReactNode;
  children: ReactNode;
}) {
  const desktop = useDesktop();
  return (
    <div
      className={cn("m-scr m-stu", plain && "m-pro", className)}
      style={skin({ h: hue })}
    >
      <div className="m-sky">
        <Dither />
      </div>
      <header className="m-sth">
        {back}
        <h1 className="m-gr">
          <b>{title}</b>
        </h1>
        {actions}
        {desktop ? null : <MainAgentFace />}
      </header>
      {children}
      {foot ? <footer className="m-ftb">{foot}</footer> : null}
    </div>
  );
}
