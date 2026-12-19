import type { GoalDetail } from "@felis/shared";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { FormDialog } from "../app-views/form-dialog.tsx";
import { Button } from "../ui/button.tsx";
import { useGoalAction } from "./goal-queries.ts";

/** Asks for more work on a goal that is over, in its own words. */
export function ReopenButton({
  workspaceId,
  goal,
  className,
}: {
  workspaceId: string;
  goal: GoalDetail;
  className?: string;
}) {
  const { t } = useTranslation("goals");
  const [asking, setAsking] = useState(false);
  const [note, setNote] = useState("");
  const action = useGoalAction(workspaceId, goal.id);
  if (!goal.mayManage) return null;
  return (
    <>
      <Button
        variant="secondary"
        size="md"
        {...(className === undefined ? {} : { className })}
        onClick={() => setAsking(true)}
      >
        <svg
          aria-hidden="true"
          width="16"
          height="16"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.8"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <path d="M4 10a8 8 0 1 1 2 8M4 4v6h6" />
        </svg>
        {t("reopen")}
      </Button>
      {asking ? (
        <FormDialog
          wide
          title={t("reopen")}
          submitLabel={t("relaunch")}
          canSubmit={note.trim() !== ""}
          state={action}
          onSubmit={() =>
            action.mutate(
              { kind: "reopen", body: note.trim() },
              { onSuccess: () => setAsking(false) },
            )
          }
          onClose={() => setAsking(false)}
        >
          <textarea
            className="textarea"
            rows={4}
            aria-label={t("reopenNote")}
            placeholder={t("reopenNote")}
            value={note}
            maxLength={8000}
            onChange={(event) => setNote(event.target.value)}
          />
        </FormDialog>
      ) : null}
    </>
  );
}
