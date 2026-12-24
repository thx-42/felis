import { useNavigate } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Tabs } from "../kit/controls.tsx";
import { useDesktop } from "../kit/device.ts";
import { ToolPage } from "../shell/tool-page.tsx";
import type { TasksView } from "./board-search.ts";

/** The Tasks page: on one line its name, the board, its two views; then the one shown. */
export function TasksFrame({
  workspaceId,
  view,
  board,
  action,
  children,
}: {
  workspaceId: string;
  view: TasksView;
  /** The board shown, which opens the others. */
  board?: ReactNode;
  action?: ReactNode;
  children: ReactNode;
}) {
  const { t } = useTranslation(["rooms", "goals"]);
  const navigate = useNavigate();
  const desktop = useDesktop();
  const views = (
    <Tabs
      label={t("board.title")}
      value={view}
      options={[
        { id: "goals", label: t("goals:views.goals") },
        { id: "todo", label: t("goals:views.todo") },
      ]}
      onChange={(next) =>
        void navigate({
          to: "/w/$workspaceId/tasks",
          params: { workspaceId },
          search: { view: next },
        })
      }
    />
  );
  return (
    <ToolPage
      workspaceId={workspaceId}
      title={
        <span className="m-crumbs">
          {t("board.title")}
          {board ? (
            <>
              <i aria-hidden="true">/</i>
              {board}
            </>
          ) : null}
        </span>
      }
      action={
        desktop ? (
          <>
            {views}
            {action}
          </>
        ) : (
          action
        )
      }
    >
      {desktop ? null : views}
      {children}
    </ToolPage>
  );
}
