import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { errorText } from "../settings/errors.ts";
import { Button } from "../ui/button.tsx";
import { TasksBar } from "./tasks-bar.tsx";

/** The board shown, its count and the archived cards switch. */
export function BoardBar({
  workspaceId,
  switcher,
  count,
  archived,
  error,
  onToggle,
}: {
  workspaceId: string;
  /** The board shown, and the menu to change it. */
  switcher: ReactNode;
  count: number;
  archived: boolean;
  error: Error | null;
  onToggle: () => void;
}) {
  const { t } = useTranslation("rooms");
  return (
    <TasksBar workspaceId={workspaceId} view="todo">
      {switcher}
      <span className="t3 num text-[13px]">
        {t("board.cardCount", { count })}
      </span>
      <Button
        variant="secondary"
        size="sm"
        className="ml-auto"
        aria-pressed={archived}
        onClick={onToggle}
      >
        {t(archived ? "board.showBoard" : "board.showArchived")}
      </Button>
      {error ? (
        <p role="alert" className="w-full text-[13px] text-danger">
          {errorText(error)}
        </p>
      ) : null}
    </TasksBar>
  );
}
