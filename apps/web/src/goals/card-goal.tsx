import type { CardDetail } from "@felis/shared";
import { Link } from "@tanstack/react-router";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useSidebar } from "../app-views/queries.ts";
import {
  Criteria,
  Faces,
  FlagIcon,
  GoalStateLabel,
  TurnsBar,
} from "./goal-bits.tsx";
import { PauseButton } from "./goal-card.tsx";
import { NewGoalDialog } from "./goal-dialogs.tsx";
import { useGoal, useGoalAction } from "./goal-queries.ts";
import { isGoing, isOver, rootPart, summaryOf } from "./goal-state.ts";

/** The goal of an open card: where it stands, and the way to its page. */
function Current({
  workspaceId,
  goalId,
}: {
  workspaceId: string;
  goalId: string;
}) {
  const { t } = useTranslation("goals");
  const goal = useGoal(workspaceId, goalId).data;
  const action = useGoalAction(workspaceId, goalId);
  const members = useSidebar(workspaceId).data?.members ?? [];
  if (!goal) return null;
  const root = rootPart(goal);
  const summary = summaryOf(goal);
  return (
    <section className="card flex-none overflow-hidden">
      <header className="t2 flex items-center gap-2 px-4 pt-3 text-[13px]">
        <FlagIcon />
        {t("goal")}
        <span className="flex-1" />
        <GoalStateLabel goal={summary} />
      </header>
      <div className="flex flex-col gap-3 px-4 py-3">
        <div>
          <span className="label">{t("reachedWhen")}</span>
          <Criteria list={root.criteria} />
        </div>
        <div className="t2 flex items-center gap-3 text-[13px]">
          <Faces ids={summary.memberIds} members={members} />
          <TurnsBar used={goal.turnsUsed} max={goal.maxTurns} />
          <span className="num">
            {t("turns", { used: goal.turnsUsed, max: goal.maxTurns })}
          </span>
        </div>
      </div>
      <footer className="flex items-center gap-2 border-t border-line px-4 py-3">
        <Link
          to="/w/$workspaceId/goals/$goalId"
          params={{ workspaceId, goalId }}
          className="btn btn-accent btn-sm"
        >
          {t("openGoal")}
        </Link>
        {goal.mayManage && isGoing(root.status) ? (
          <PauseButton goal={goal} action={action} />
        ) : null}
      </footer>
    </section>
  );
}

/** In a card's panel: its goal, or the way to make it one (D-232). */
export function CardGoal({
  workspaceId,
  card,
  onLaunched,
}: {
  workspaceId: string;
  card: CardDetail;
  /** The card left the board for the Goals page. */
  onLaunched: () => void;
}) {
  const { t } = useTranslation("goals");
  const [making, setMaking] = useState(false);
  const { goal } = card;
  return (
    <>
      {goal ? <Current workspaceId={workspaceId} goalId={goal.id} /> : null}
      {(goal === null || isOver(goal.status)) && !card.archived ? (
        <div className="flex flex-col items-start gap-2">
          <button type="button" className="btn" onClick={() => setMaking(true)}>
            <FlagIcon />
            {t(goal ? "makeAgain" : "make")}
          </button>
          <p className="t3 text-[13px]">{t("makeHint")}</p>
        </div>
      ) : null}
      {making ? (
        <NewGoalDialog
          workspaceId={workspaceId}
          card={card}
          onLaunched={onLaunched}
          onClose={() => setMaking(false)}
        />
      ) : null}
    </>
  );
}
