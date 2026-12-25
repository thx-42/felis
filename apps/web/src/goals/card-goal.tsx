import type { CardDetail } from "@felis/shared";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useSidebar } from "../app-views/queries.ts";
import { IconTile } from "../kit/bits.tsx";
import { skin } from "../kit/hue.ts";
import { RowButton } from "../kit/row.tsx";
import { Criteria, memberHue, TurnsBar } from "./goal-bits.tsx";
import { NewGoalDialog } from "./goal-dialogs.tsx";
import { PanTop, PauseButton } from "./goal-pan.tsx";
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
  const met = root.criteria.filter((one) => one.met).length;
  const chief = members.find((one) => one.id === root.memberId);
  const held = goal.paused === "turns" || goal.paused === "error";
  return (
    <section className="m-pan m-gcd" style={skin({ h: memberHue(chief) })}>
      <PanTop
        workspaceId={workspaceId}
        goal={{ ...summaryOf(goal), title: root.title }}
        text={t("criteria", { met, count: root.criteria.length })}
        mine={goal.mayManage}
        members={members}
      />
      <Criteria list={root.criteria} />
      <div className="m-flx m-gft">
        <TurnsBar used={goal.turnsUsed} max={goal.maxTurns} />
        <span className="m-gr" />
        {goal.mayManage && isGoing(root.status) && !held ? (
          <PauseButton
            title={root.title}
            paused={goal.paused !== null}
            action={action}
          />
        ) : null}
      </div>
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
        <div className="m-box">
          <RowButton
            lead={<IconTile name="flag" />}
            title={t(goal ? "makeAgain" : "make")}
            text={t("makeHint")}
            onClick={() => setMaking(true)}
          />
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
