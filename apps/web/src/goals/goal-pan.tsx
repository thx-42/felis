import type {
  GoalDetail,
  GoalListItem,
  GoalSummary,
  SidebarMember,
} from "@felis/shared";
import { Link } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { activityText } from "../chat/activity-line.tsx";
import { Dither, Pix } from "../kit/bits.tsx";
import { skin } from "../kit/hue.ts";
import { errorText } from "../settings/errors.ts";
import { GoalAct } from "./goal-act.tsx";
import { Faces, GoalStateLabel, memberHue, TurnsBar } from "./goal-bits.tsx";
import { useGoal, useGoalAction } from "./goal-queries.ts";
import { isGoing, isOver } from "./goal-state.ts";

/** Who does what right now, else how much of it is reached. */
function useNow(goal: GoalListItem, members: readonly SidebarMember[]) {
  const { t } = useTranslation("goals");
  const agents = goal.doing.map(({ memberId, doing }) => ({
    name: members.find((one) => one.id === memberId)?.displayName ?? "",
    doing,
  }));
  return agents.length === 0 || goal.paused !== null || goal.asks
    ? t("criteria", { met: goal.criteria.met, count: goal.criteria.total })
    : activityText(agents);
}

/** Holds the goal, or lets it go on. */
export function PauseButton({
  title,
  paused,
  action,
  className = "m-bt m-sm",
}: {
  title: string;
  paused: boolean;
  action: ReturnType<typeof useGoalAction>;
  className?: string;
}) {
  const { t } = useTranslation("goals");
  return (
    <button
      type="button"
      className={className}
      aria-label={t(paused ? "resumeGoal" : "pauseGoal", { title })}
      disabled={action.isPending}
      onClick={() => action.mutate({ kind: paused ? "resume" : "pause" })}
    >
      {t(paused ? "resume" : "pause")}
    </button>
  );
}

/** The top of a goal's card: who, its name, where it stands; it leads to its page. */
export function PanTop({
  workspaceId,
  goal,
  text,
  mine = false,
  members,
}: {
  workspaceId: string;
  goal: GoalSummary & { title: string };
  text: ReactNode;
  mine?: boolean;
  members: readonly SidebarMember[];
}) {
  const working = goal.paused === null && !goal.asks && isGoing(goal.status);
  return (
    <Link
      to="/w/$workspaceId/goals/$goalId"
      params={{ workspaceId, goalId: goal.id }}
      aria-label={goal.title}
      className="m-flx m-gtp"
    >
      <Faces ids={goal.memberIds.slice(0, 4)} members={members} size={38} />
      <span className="m-gr min-w-0">
        <h3 className="[overflow-wrap:anywhere]">{goal.title}</h3>
        <p>{text}</p>
      </span>
      {working ? <Pix /> : null}
      <GoalStateLabel goal={goal} mine={mine} />
    </Link>
  );
}

function Act({
  workspaceId,
  detail,
  members,
}: {
  workspaceId: string;
  detail: GoalDetail;
  members: readonly SidebarMember[];
}) {
  const action = useGoalAction(workspaceId, detail.id);
  return (
    <GoalAct
      workspaceId={workspaceId}
      goal={detail}
      members={members}
      action={action}
    />
  );
}

function Need(props: {
  workspaceId: string;
  goalId: string;
  members: readonly SidebarMember[];
}) {
  const { workspaceId, goalId, members } = props;
  const detail = useGoal(workspaceId, goalId).data;
  return detail ? (
    <Act workspaceId={workspaceId} detail={detail} members={members} />
  ) : null;
}

/** A goal in the list: what it waits for is answered without opening it. */
export function GoalPan({
  workspaceId,
  goal,
  members,
}: {
  workspaceId: string;
  goal: GoalListItem;
  members: readonly SidebarMember[];
}) {
  const action = useGoalAction(workspaceId, goal.id);
  const now = useNow(goal, members);
  const chief = members.find((one) => one.id === goal.memberIds[0]);
  const steered = goal.mayManage && isGoing(goal.status);
  const held = goal.paused === "turns" || goal.paused === "error";
  return (
    <li className="m-pan m-gcd" style={skin({ h: memberHue(chief) })}>
      {goal.needsYou ? <Dither /> : null}
      <PanTop {...{ workspaceId, goal, members }} text={now} mine />
      {goal.needsYou ? (
        <Need workspaceId={workspaceId} goalId={goal.id} members={members} />
      ) : null}
      {isOver(goal.status) ? null : (
        <div className="m-flx m-gft">
          <TurnsBar used={goal.turnsUsed} max={goal.maxTurns} />
          <span className="m-gr" />
          {steered && !held ? (
            <PauseButton
              title={goal.title}
              paused={goal.paused !== null}
              action={action}
            />
          ) : null}
        </div>
      )}
      {action.error ? (
        <p role="alert" className="m-err">
          {errorText(action.error)}
        </p>
      ) : null}
    </li>
  );
}
