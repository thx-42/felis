import type { GoalDetail } from "@felis/shared";
import { useId, useState } from "react";
import { useTranslation } from "react-i18next";
import { FormDialog } from "../app-views/form-dialog.tsx";
import { useGoalAction } from "./goal-queries.ts";

/** Asks for more work on a goal that is over, in its own words. */
export function ReopenButton({
  workspaceId,
  goal,
  className = "m-bt m-sm",
}: {
  workspaceId: string;
  goal: GoalDetail;
  className?: string;
}) {
  const { t } = useTranslation("goals");
  const noteId = useId();
  const [asking, setAsking] = useState(false);
  const [note, setNote] = useState("");
  const action = useGoalAction(workspaceId, goal.id);
  if (!goal.mayManage) return null;
  return (
    <>
      <button
        type="button"
        className={className}
        onClick={() => setAsking(true)}
      >
        {t("reopen")}
      </button>
      {asking ? (
        <FormDialog
          single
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
          <div>
            <label className="m-lb" htmlFor={noteId}>
              {t("reopenNote")}
            </label>
            <textarea
              id={noteId}
              className="m-fld m-gta"
              placeholder={t("reopenExample")}
              value={note}
              maxLength={8000}
              onChange={(event) => setNote(event.target.value)}
            />
          </div>
        </FormDialog>
      ) : null}
    </>
  );
}
