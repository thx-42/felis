import type { GoalDetail } from "@felis/shared";
import { useTranslation } from "react-i18next";
import { ReopenButton } from "./goal-reopen.tsx";
import { rootPart } from "./goal-state.ts";

/** Stopped: what became of it, and the way to ask for more. */
export function GoalEnd({
  workspaceId,
  goal,
}: {
  workspaceId: string;
  goal: GoalDetail;
}) {
  const { t } = useTranslation("goals");
  const root = rootPart(goal);
  if (root.status !== "stopped") return null;
  return (
    <section
      aria-label={t("state.stopped")}
      className="card mx-4 mt-4 flex flex-none flex-col overflow-hidden text-sm"
    >
      <header className="flex flex-none flex-wrap items-center gap-x-3 gap-y-1.5 border-b border-line px-4 py-3">
        <h2 className="flex items-center gap-2 font-semibold">
          <span className="dot off" aria-hidden="true" />
          {t("state.stopped")}
        </h2>
        <ReopenButton
          workspaceId={workspaceId}
          goal={goal}
          className="ml-auto"
        />
      </header>
    </section>
  );
}
