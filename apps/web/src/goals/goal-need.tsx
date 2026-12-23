import type { GoalDetail, GoalListItem, SidebarMember } from "@felis/shared";
import { Link } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";
import { errorText } from "../settings/errors.ts";
import { GoalAsk } from "./goal-ask.tsx";
import { Criteria, Faces, GoalStateLabel } from "./goal-bits.tsx";
import { Decision, PauseButton } from "./goal-card.tsx";
import { useGoal, useGoalAction } from "./goal-queries.ts";
import { rootPart } from "./goal-state.ts";

type Props = {
  workspaceId: string;
  goal: GoalListItem;
  members: readonly SidebarMember[];
};

function OpenLink({ workspaceId, goal }: Omit<Props, "members">) {
  const { t } = useTranslation("goals");
  return (
    <Link
      to="/w/$workspaceId/goals/$goalId"
      params={{ workspaceId, goalId: goal.id }}
      className="btn btn-sm btn-ghost ml-auto"
    >
      {t("open")}
    </Link>
  );
}

/** All of what is launched, as written, so that nothing starts unread. */
function ToLaunch({
  workspaceId,
  detail,
  members,
}: {
  workspaceId: string;
  detail: GoalDetail;
  members: readonly SidebarMember[];
}) {
  const { t } = useTranslation("goals");
  const action = useGoalAction(workspaceId, detail.id);
  const root = rootPart(detail);
  return (
    <>
      <div className="relative flex flex-1 flex-col gap-3 px-4 pb-4">
        <p className="t2 max-h-32 overflow-y-auto whitespace-pre-wrap text-sm [overflow-wrap:anywhere]">
          {root.objective}
        </p>
        <div>
          <span className="label">{t("reachedWhen")}</span>
          <Criteria list={root.criteria} />
        </div>
        <span className="t3 num text-[13px]">
          {t("upTo", { count: detail.maxTurns })}
        </span>
        {action.error ? (
          <p role="alert" className="text-[13px] text-danger">
            {errorText(action.error)}
          </p>
        ) : null}
      </div>
      <Decision
        workspaceId={workspaceId}
        goal={detail}
        action={action}
        members={members}
      />
    </>
  );
}

/** Out of turns, or stopped by an error: the human says whether it goes on. */
function Held({
  workspaceId,
  goal,
  detail,
}: Omit<Props, "members"> & { detail: GoalDetail }) {
  const { t } = useTranslation("goals");
  const action = useGoalAction(workspaceId, goal.id);
  return (
    <>
      <p className="t2 relative flex-1 px-4 pb-4 text-sm [overflow-wrap:anywhere]">
        {goal.paused === "turns"
          ? t("heldTurns")
          : t("heldError", { error: detail.error ?? "" })}
      </p>
      {action.error ? (
        <p role="alert" className="px-4 pb-3 text-[13px] text-danger">
          {errorText(action.error)}
        </p>
      ) : null}
      <footer className="flex items-center gap-2 border-t border-line px-4 py-3">
        <PauseButton goal={detail} action={action} />
        <OpenLink workspaceId={workspaceId} goal={goal} />
      </footer>
    </>
  );
}

function Asked({ workspaceId, goal, members }: Props) {
  return (
    <>
      <div className="relative flex flex-1 flex-col gap-4 px-4 pb-4">
        {goal.asking.map(({ threadId, memberId }) => (
          <GoalAsk
            key={threadId}
            bare
            workspaceId={workspaceId}
            threadId={threadId}
            member={members.find((one) => one.id === memberId)}
          />
        ))}
      </div>
      <footer className="flex border-t border-line px-4 py-2">
        <OpenLink workspaceId={workspaceId} goal={goal} />
      </footer>
    </>
  );
}

/** A goal that waits for the reader, answered without opening it. */
export function GoalNeed(props: Props) {
  const { workspaceId, goal, members } = props;
  const detail = useGoal(workspaceId, goal.id).data;
  return (
    <li className="card relative flex flex-col overflow-hidden">
      <span className="fade fade-down o-10 [--fade:var(--warn)]" />
      <header className="relative flex items-center gap-2 px-4 pt-3.5 pb-2">
        <Faces ids={goal.memberIds.slice(0, 4)} members={members} />
        <span className="flex-1" />
        <GoalStateLabel goal={goal} mine />
      </header>
      <h3 className="relative px-4 pb-2 text-md font-semibold [overflow-wrap:anywhere]">
        {goal.title}
      </h3>
      {goal.asking.length > 0 ? (
        <Asked {...props} />
      ) : detail === undefined ? null : goal.status === "approval" ? (
        <ToLaunch workspaceId={workspaceId} detail={detail} members={members} />
      ) : (
        <Held workspaceId={workspaceId} goal={goal} detail={detail} />
      )}
    </li>
  );
}
