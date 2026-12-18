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
  const done = root.status === "done";
  return (
    <section
      aria-label={done ? t("report") : t("state.stopped")}
      className="card mx-4 mt-4 flex max-h-[55%] flex-none flex-col overflow-hidden text-sm"
    >
      <header className="flex flex-none flex-wrap items-center gap-x-3 gap-y-1.5 border-b border-line px-4 py-3">
        <h2 className="flex items-center gap-2 font-semibold">
          <span className={done ? "dot" : "dot off"} aria-hidden="true" />
          {done ? t("report") : t("state.stopped")}
        </h2>
        {done ? (
          <span className="t3 num text-xs">
            {t("doneIn", { count: goal.turnsUsed })}
          </span>
        ) : null}
        {goal.mayManage ? (
          <Button
            variant="secondary"
            size="sm"
            className="ml-auto"
            onClick={() => setAsking(true)}
          >
            {t("reopen")}
          </Button>
        ) : null}
      </header>
      {done && root.report !== null ? (
        <div className="min-h-0 flex-1 overflow-y-auto px-4 py-4">
          <Markdown text={root.report} className="text-[15px] leading-[1.7]" />
        </div>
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
