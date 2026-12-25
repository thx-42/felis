import type { GroupColor, Role } from "@felis/shared";
import type { ReactNode } from "react";
import { cn } from "../lib/cn.ts";
import { LineIcon } from "../ui/line-icon.tsx";
import { icons } from "./icons.ts";
import "../org/org-tree.css";

/** A role's shield, or a team's chart, in its colour. */
export function RoleBadge({ role }: { role: Pick<Role, "color" | "team"> }) {
  return <IconBadge icon={role.team ? "team" : "roles"} color={role.color} />;
}

export function IconBadge({
  icon,
  color = "grey",
}: {
  icon: keyof typeof icons;
  color?: GroupColor;
}) {
  return (
    <span aria-hidden="true" className={`org-${color} m-ic m-rb`}>
      <LineIcon d={icons[icon]} className="size-4" />
    </span>
  );
}

export function RoleDot({ color }: { color: GroupColor }) {
  return (
    <span
      aria-hidden="true"
      className={`org-${color} org-dot size-2.5 flex-none rounded-full`}
    />
  );
}

/** A titled part of a page, with an action at its right. */
export function Part({
  title,
  action,
  children,
}: {
  title: ReactNode;
  action?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section>
      <div className="m-sub m-stgr">
        <h2>{title}</h2>
        {action}
      </div>
      {children}
    </section>
  );
}

/** Rows in one frame, a line between each. */
export function Rows({
  as: Tag = "div",
  children,
}: {
  as?: "div" | "ul";
  children: ReactNode;
}) {
  return <Tag className="m-box">{children}</Tag>;
}

export const lineClass = "m-row";

export function LineText({
  name,
  hint,
}: {
  name: ReactNode;
  hint?: ReactNode;
}) {
  return (
    <span className="m-tx">
      {name}
      {hint ? <p>{hint}</p> : null}
    </span>
  );
}

export function Line({
  face,
  name,
  hint,
  children,
}: {
  face?: ReactNode;
  name: ReactNode;
  hint?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <div className={lineClass}>
      {face}
      <LineText name={name} hint={hint} />
      {children}
    </div>
  );
}

/** A box that says yes or no, big enough for a finger. */
export function Tick({
  label,
  on,
  disabled = false,
  onChange,
}: {
  label: string;
  on: boolean;
  disabled?: boolean;
  onChange: (on: boolean) => void;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!on)}
      className="m-tick"
    >
      <LineIcon d={icons.check} />
    </button>
  );
}

/** What a setting comes to, for each member: lit when it applies to them. */
export function Preview({
  title,
  rows,
}: {
  title: string;
  rows: {
    id: string;
    face: ReactNode;
    name: string;
    note: string;
    on: boolean;
  }[];
}) {
  return (
    <section>
      <h2 className="m-sub">{title}</h2>
      <ul className="m-box">
        {rows.map((row) => (
          <li key={row.id} className={cn("m-row", !row.on && "m-dim")}>
            {row.face}
            <span className="m-tx">{row.name}</span>
            <span className="m-val">{row.note}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}
