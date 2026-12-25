import type { GoalCard, GoalDetail } from "@felis/shared";
import { Link } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";
import { useSidebar } from "../app-views/queries.ts";
import { Dither } from "../kit/bits.tsx";
import { skin } from "../kit/hue.ts";
import { errorText } from "../settings/errors.ts";
import { GoalAct, hasAct } from "./goal-act.tsx";
import { memberHue, TurnsBar } from "./goal-bits.tsx";
import { PanTop, PauseButton } from "./goal-pan.tsx";
import { useGoal, useGoalAction } from "./goal-queries.ts";
import { isGoing, rootPart, summaryOf } from "./goal-state.ts";

/** Once launched: the turns taken, and the way to its page. */
function Progress({
  workspaceId,
  goal,
  action,
}: {
  workspaceId: string;
  goal: GoalDetail;
  action: ReturnType<typeof useGoalAction>;
}) {
  const { t } = useTranslation("goals");
  const root = rootPart(goal);
  const held = goal.paused === "turns" || goal.paused === "error";
  return (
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
      <Link
        to="/w/$workspaceId/goals/$goalId"
        params={{ workspaceId, goalId: goal.id }}
        className="m-bt m-sm inline-grid place-items-center"
      >
        {t("open")}
      </Link>
    </div>
  );
}

function Body({
  workspaceId,
  goal,
}: {
  workspaceId: string;
  goal: GoalDetail;
}) {
  const { t } = useTranslation("goals");
  const action = useGoalAction(workspaceId, goal.id);
  const members = useSidebar(workspaceId).data?.members ?? [];
  const root = rootPart(goal);
  const met = root.criteria.filter((one) => one.met).length;
  const started = isGoing(root.status) || root.status === "done";
  return (
    <>
      <PanTop
        workspaceId={workspaceId}
        goal={{ ...summaryOf(goal), title: root.title }}
        text={t("criteria", { met, count: root.criteria.length })}
        mine={goal.mayManage}
        members={members}
      />
      {hasAct(goal, members) ? (
        <GoalAct {...{ workspaceId, goal, members, action }} />
      ) : null}
      {started ? <Progress {...{ workspaceId, goal, action }} /> : null}
    </>
  );
}

/** A goal in the conversation, as it is now: launched from there (D-232). */
export function GoalCardView({
  card,
  workspaceId,
}: {
  card: GoalCard;
  workspaceId: string;
}) {
  const { t } = useTranslation("goals");
  const { data: goal, error } = useGoal(workspaceId, card.goalId);
  const members = useSidebar(workspaceId).data?.members ?? [];
  const chief = goal ? rootPart(goal).memberId : undefined;
  return (
    <section
      aria-label={t("goal")}
      className="m-pan m-gcd mt-2 max-w-2xl"
      style={skin({ h: memberHue(members.find(({ id }) => id === chief)) })}
    >
      <Dither />
      {goal ? (
        <Body workspaceId={workspaceId} goal={goal} />
      ) : (
        <>
          <h3>{card.title}</h3>
          {error ? <p>{errorText(error)}</p> : null}
        </>
      )}
    </section>
  );
}
