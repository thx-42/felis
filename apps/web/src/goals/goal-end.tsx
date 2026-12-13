import type { GoalDetail } from "@felis/shared";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { FormDialog } from "../app-views/form-dialog.tsx";
import { Markdown } from "../chat/markdown.tsx";
import { Button } from "../ui/button.tsx";
import { useGoalAction } from "./goal-queries.ts";
import { rootPart } from "./goal-state.ts";

/** Reached or stopped: what came of it, and the way to ask for more. */
export function GoalEnd({
  workspaceId,
  goal,
}: {
  workspaceId: string;
  goal: GoalDetail;
}) {
  const { t } = useTranslation("goals");
  const [asking, setAsking] = useState(false);
  const [note, setNote] = useState("");
  const action = useGoalAction(workspaceId, goal.id);
  const root = rootPart(goal);
  if (root.status !== "done" && root.status !== "stopped") return null;
  return (
    <section className="card mx-4 mt-4 flex max-h-[45%] flex-none flex-col gap-3 overflow-y-auto p-4 text-sm">
      <p className="flex items-center gap-2 font-semibold">
        <span
          className={root.status === "done" ? "dot" : "dot off"}
          aria-hidden="true"
        />
        {root.status === "done"
          ? t("doneIn", { count: goal.turnsUsed })
          : t("state.stopped")}
      </p>
      {root.status === "done" && root.report !== null ? (
        <Markdown text={root.report} />
      ) : null}
      {goal.mayManage ? (
        <Button
          variant="secondary"
          size="sm"
          className="self-start"
          onClick={() => setAsking(true)}
        >
          {t("reopen")}
        </Button>
      ) : null}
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
    </section>
  );
}
