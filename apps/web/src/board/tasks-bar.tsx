import { Link } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { GoalsWaiting } from "../goals/goals-waiting.tsx";
import type { TasksView } from "./board-search.ts";

/** The top of the Tasks page: its two views, then what the one shown offers. */
export function TasksBar({
  workspaceId,
  view,
  children,
}: {
  workspaceId: string;
  view: TasksView;
  children?: ReactNode;
}) {
  const { t } = useTranslation(["rooms", "goals"]);
  const tab = (name: TasksView) => ({
    to: "/w/$workspaceId/tasks" as const,
    params: { workspaceId },
    search: { view: name },
    className: view === name ? "on" : "",
    "aria-current": view === name ? ("page" as const) : undefined,
  });
  return (
    <header className="flex min-h-16 flex-none flex-wrap items-center gap-3 border-b border-line px-4 py-2 md:px-7">
      <h1 className="h1 text-[20px] max-md:sr-only">{t("board.title")}</h1>
      <nav className="seg" aria-label={t("board.title")}>
        <Link {...tab("goals")}>
          {t("goals:views.goals")}
          <GoalsWaiting workspaceId={workspaceId} />
        </Link>
        <Link {...tab("todo")}>{t("goals:views.todo")}</Link>
      </nav>
      {children}
    </header>
  );
}
