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
    <span
      aria-hidden="true"
      className={`org-${color} grid size-8 flex-none place-items-center rounded-[10px] bg-[color-mix(in_oklab,var(--group)_16%,transparent)] text-[var(--group)]`}
    >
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
    <section className="flex flex-col gap-2">
      <div className="flex min-h-[34px] flex-wrap items-center gap-2.5">
        <h2 className="mr-auto text-sm font-semibold">{title}</h2>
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
  return (
    <Tag className="divide-y divide-line overflow-hidden rounded-lg border border-line bg-surface">
      {children}
    </Tag>
  );
}

export const lineClass = "flex min-h-14 w-full items-center gap-3 px-3.5 py-2";

export function LineText({
  name,
  hint,
}: {
  name: ReactNode;
  hint?: ReactNode;
}) {
  return (
    <span className="flex min-w-0 flex-1 flex-col text-left">
      <span className="truncate text-sm font-medium">{name}</span>
      {hint ? <span className="text-[13px] text-ink-3">{hint}</span> : null}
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

export function Switch({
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
      className={cn(
        "switch cursor-pointer disabled:cursor-default",
        on && "on",
      )}
    />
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
      className="group grid h-9 w-11 flex-none cursor-pointer place-items-center rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent disabled:cursor-default"
    >
      <span className="grid size-[22px] place-items-center rounded-[7px] border-[1.5px] border-line-2 text-transparent group-enabled:group-hover:border-accent group-aria-checked:border-accent group-aria-checked:bg-accent group-aria-checked:text-accent-ink group-disabled:group-aria-checked:border-line-2 group-disabled:group-aria-checked:bg-line-2 group-disabled:group-aria-checked:text-ink-2">
        <LineIcon d={icons.check} className="size-3.5 [stroke-width:2.6]" />
      </span>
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
    <section className="relative overflow-hidden rounded-lg border border-line bg-surface p-4">
      <div className="fade fade-down o-10" aria-hidden="true" />
      <h2 className="relative text-sm font-semibold">{title}</h2>
      <ul className="relative mt-2.5 flex flex-col gap-2">
        {rows.map((row) => (
          <li
            key={row.id}
            className={cn(
              "flex items-center gap-2.5 text-sm",
              !row.on && "opacity-45",
            )}
          >
            {row.face}
            <span className="truncate">{row.name}</span>
            <span className="ml-auto text-right text-[13px] text-ink-3">
              {row.note}
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}
