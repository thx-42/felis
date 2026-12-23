import { useNavigate } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Tabs } from "../kit/controls.tsx";
import { ToolPage } from "../shell/tool-page.tsx";
import type { TasksView } from "./board-search.ts";

/** The Tasks page: its title, its two views, then the one shown. */
export function TasksFrame({
  workspaceId,
  view,
  onNew,
  children,
}: {
  workspaceId: string;
  view: TasksView;
  onNew: () => void;
  children: ReactNode;
}) {
  const { t } = useTranslation(["rooms", "goals"]);
  const navigate = useNavigate();
  return (
    <ToolPage
      workspaceId={workspaceId}
      title={t("board.title")}
      text={t("goals:page")}
      action={
        <button type="button" className="m-bt" onClick={onNew}>
          {t("goals:new")}
        </button>
      }
    >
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
      {children}
    </ToolPage>
  );
}
