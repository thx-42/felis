import type { GoalDetail } from "@felis/shared";
import * as Menu from "@radix-ui/react-dropdown-menu";
import { Link } from "@tanstack/react-router";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { FormDialog } from "../app-views/form-dialog.tsx";
import { GoalStateLabel } from "./goal-bits.tsx";
import { PauseButton } from "./goal-card.tsx";
import type { useGoalAction } from "./goal-queries.ts";
import { isGoing, rootPart, summaryOf } from "./goal-state.ts";

type Action = ReturnType<typeof useGoalAction>;

const line = {
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 1.7,
  strokeLinecap: "round",
  strokeLinejoin: "round",
} as const;

function StopDialog({
  action,
  onClose,
}: {
  action: Action;
  onClose: () => void;
}) {
  const { t } = useTranslation("goals");
  return (
    <FormDialog
      danger
      title={t("stopTitle")}
      submitLabel={t("stop")}
      state={action}
      onSubmit={() =>
        action.mutate({ kind: "stop" }, { onSuccess: () => onClose() })
      }
      onClose={onClose}
    >
      <p className="t2 text-sm">{t("stopText")}</p>
    </FormDialog>
  );
}

function More({ onStop }: { onStop: () => void }) {
  const { t } = useTranslation("goals");
  return (
    <Menu.Root modal={false}>
      <Menu.Trigger aria-label={t("more")} className="icon-btn flex-none">
        <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true">
          <path {...line} strokeWidth={2.4} d="M5 12h.01M12 12h.01M19 12h.01" />
        </svg>
      </Menu.Trigger>
      <Menu.Portal>
        <Menu.Content align="end" sideOffset={4} className="pop z-30 p-1">
          <Menu.Item
            onSelect={onStop}
            className="flex min-h-9 cursor-pointer items-center rounded-sm px-3 text-sm text-danger outline-none data-[highlighted]:bg-hover"
          >
            {t("stop")}
          </Menu.Item>
        </Menu.Content>
      </Menu.Portal>
    </Menu.Root>
  );
}

/** The goal's name, where it stands, and the ways to hold or stop it. */
export function GoalHeader({
  workspaceId,
  goal,
  action,
}: {
  workspaceId: string;
  goal: GoalDetail;
  action: Action;
}) {
  const { t } = useTranslation("goals");
  const [stopping, setStopping] = useState(false);
  const root = rootPart(goal);
  const steering = goal.mayManage && isGoing(root.status);
  return (
    <header className="flex h-14 flex-none items-center gap-2.5 border-b border-line px-3 md:px-5">
      <Link
        to="/w/$workspaceId/tasks"
        params={{ workspaceId }}
        search={goal.cardId === null ? {} : { card: goal.cardId }}
        aria-label={t("back")}
        className="icon-btn flex-none"
      >
        <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true">
          <path {...line} d="M15 6l-6 6 6 6" />
        </svg>
      </Link>
      <h1 className="min-w-0 truncate text-sm font-semibold md:text-md">
        {root.title}
      </h1>
      <GoalStateLabel goal={summaryOf(goal)} className="max-sm:hidden" />
      <span className="flex-1" />
      {steering ? (
        <>
          <PauseButton goal={goal} action={action} />
          <More onStop={() => setStopping(true)} />
        </>
      ) : null}
      {stopping ? (
        <StopDialog action={action} onClose={() => setStopping(false)} />
      ) : null}
    </header>
  );
}
