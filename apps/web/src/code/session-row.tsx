import type { ProjectSession } from "@felis/shared";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { cn } from "../lib/cn.ts";

/** Merged and closed say so by their colour; an open one by what its agent does. */
export function dotOf(session: ProjectSession): string {
  if (session.state === "merged") return "bg-ok";
  if (session.state === "closed") return "bg-ink-3";
  if (session.activity === "working") return "animate-pulse bg-accent";
  if (session.activity === "waiting") return "bg-warn";
  return "bg-ink-3/60";
}

/** One line of the list, whatever it opens. */
export function ListRow({
  active,
  dot,
  onOpen,
  children,
}: {
  active: boolean;
  dot: string;
  onOpen: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onOpen}
      aria-current={active ? "true" : undefined}
      className={cn(
        "flex min-h-8 w-full items-center gap-2 rounded-md px-2 text-left text-sm text-ink-2 hover:bg-hover max-md:min-h-[var(--touch)]",
        active && "bg-raised text-ink shadow-[inset_0_0_0_1px_var(--line-2)]",
      )}
    >
      <span
        aria-hidden="true"
        className={cn("size-[7px] flex-none rounded-full", dot)}
      />
      {children}
    </button>
  );
}

export function SessionRow({
  session,
  active,
  place,
  onOpen,
}: {
  session: ProjectSession;
  active: boolean;
  /** Its project, where the list does not already say it. */
  place?: string;
  onOpen: () => void;
}) {
  const { t } = useTranslation("projects");
  const state =
    session.state !== "active"
      ? t(`code.state.${session.state}`)
      : session.activity === "waiting" && place === undefined
        ? t("code.state.waiting")
        : place;
  return (
    <ListRow active={active} dot={dotOf(session)} onOpen={onOpen}>
      <span className="min-w-0 flex-1 truncate">{session.title}</span>
      {state === undefined ? null : (
        <span className="t3 max-w-[45%] flex-none truncate text-xs">
          {state}
        </span>
      )}
    </ListRow>
  );
}
