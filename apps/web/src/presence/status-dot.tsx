import type { MemberStatus } from "@felis/shared";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { cn } from "../lib/cn.ts";

/** Filled when present, a ring when away (D-147). */
const colors: Record<MemberStatus, string> = {
  online: "bg-ok",
  idle: "bg-warn",
  dnd: "bg-danger",
  offline: "bg-transparent shadow-[inset_0_0_0_1.5px_var(--ink-3)]",
  working: "bg-accent",
  computing: "bg-accent-strong",
  waiting: "bg-warn",
  reviewing: "bg-accent",
};

export function StatusDot({
  status,
  className,
}: {
  status: MemberStatus;
  className?: string;
}) {
  return (
    <span
      aria-hidden="true"
      data-status={status}
      className={cn(
        "block size-2.5 rounded-full ring-2 ring-panel",
        colors[status],
        className,
      )}
    />
  );
}

/** A photo with its status dot at the bottom right, as on Discord. */
export function WithStatus({
  status,
  children,
}: {
  status: MemberStatus | undefined;
  children: ReactNode;
}) {
  return (
    <span className="relative inline-flex flex-none">
      {children}
      {status === undefined ? null : (
        <StatusDot
          status={status}
          className="absolute -bottom-0.5 -right-0.5"
        />
      )}
    </span>
  );
}

/** The words for a status, to put under a pseudo. */
export function useStatusLabel() {
  const { t } = useTranslation("shell");
  return (status: MemberStatus) => t(`status.${status}`);
}
