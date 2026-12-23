import type { GoalListItem, SidebarMember } from "@felis/shared";
import { Link } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";
import { activityText } from "../chat/activity-line.tsx";
import { currentLocale } from "../i18n/i18n.ts";
import { cn } from "../lib/cn.ts";
import { errorText } from "../settings/errors.ts";
import { PixLoader } from "../ui/pix-loader.tsx";
import { Faces, GoalStateLabel, TurnsBar } from "./goal-bits.tsx";
import { useGoalAction } from "./goal-queries.ts";
import { isGoing } from "./goal-state.ts";

type Props = {
  workspaceId: string;
  goal: GoalListItem;
  members: readonly SidebarMember[];
};

/** Its title leads to its page, from anywhere on the line. */
function Title({
  workspaceId,
  goal,
  className,
}: Omit<Props, "members"> & { className?: string }) {
  return (
    <Link
      to="/w/$workspaceId/goals/$goalId"
      params={{ workspaceId, goalId: goal.id }}
      className={cn(
        "block truncate text-sm after:absolute after:inset-0 focus-visible:outline-none focus-visible:after:ring-2 focus-visible:after:ring-accent focus-visible:after:ring-inset",
        className,
      )}
    >
      {goal.title}
    </Link>
  );
}

/** Who does what right now, else where the goal stands. */
function Now({ goal, members }: Omit<Props, "workspaceId">) {
  const agents = goal.doing.map(({ memberId, doing }) => ({
    name: members.find((one) => one.id === memberId)?.displayName ?? "",
    doing,
  }));
  if (agents.length === 0 || goal.paused !== null || goal.asks) {
    return <GoalStateLabel goal={goal} />;
  }
  return (
    <span className="t2 flex min-w-0 items-center gap-2 text-[13px]">
      <PixLoader />
      <span className="truncate">{activityText(agents)}</span>
    </span>
  );
}

function Met({ met, total }: GoalListItem["criteria"]) {
  const { t } = useTranslation("goals");
  return (
    <span className="t2 num flex items-center gap-2.5 text-[13px] max-lg:hidden">
      <span className="flex gap-1" aria-hidden="true">
        {Array.from({ length: total }, (_, index) => (
          <i
            // biome-ignore lint/suspicious/noArrayIndexKey: identical marks, never reordered
            key={index}
            className={cn(
              "h-1.5 w-3 rounded-full",
              index < met ? "bg-ok" : "bg-line-2",
            )}
          />
        ))}
      </span>
      {t("criteria", { met, count: total })}
    </span>
  );
}

function Hold({ workspaceId, goal }: Omit<Props, "members">) {
  const { t } = useTranslation("goals");
  const action = useGoalAction(workspaceId, goal.id);
  if (!goal.mayManage || !isGoing(goal.status)) return <span />;
  const held = goal.paused !== null;
  return (
    <>
      <button
        type="button"
        className="icon-btn relative z-[1]"
        aria-label={t(held ? "resumeGoal" : "pauseGoal", { title: goal.title })}
        disabled={action.isPending}
        onClick={() => action.mutate({ kind: held ? "resume" : "pause" })}
      >
        <svg
          width="16"
          height="16"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.8"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d={held ? "M8 5l11 7-11 7z" : "M9 6v12M15 6v12"} />
        </svg>
      </button>
      {action.error ? (
        <p
          role="alert"
          className="col-span-full text-right text-[13px] text-danger"
        >
          {errorText(action.error)}
        </p>
      ) : null}
    </>
  );
}

/** A goal going on: who, what they do, what is reached, the turns left. */
export function GoalLine({ workspaceId, goal, members }: Props) {
  const { t } = useTranslation("goals");
  return (
    <li className="relative grid grid-cols-[minmax(0,1fr)_34px] items-center gap-x-5 gap-y-2 px-4 py-3 hover:bg-hover md:grid-cols-[92px_minmax(0,1fr)_190px_34px] lg:grid-cols-[92px_minmax(0,1fr)_160px_190px_34px]">
      <span className="max-md:order-3 max-md:col-span-2">
        <Faces ids={goal.memberIds.slice(0, 4)} members={members} />
      </span>
      <div className="flex min-w-0 flex-col gap-1">
        <Title workspaceId={workspaceId} goal={goal} className="font-medium" />
        <Now goal={goal} members={members} />
      </div>
      <Met {...goal.criteria} />
      <span className="t2 flex items-center gap-2.5 text-[13px] max-md:order-4 max-md:col-span-2">
        <TurnsBar used={goal.turnsUsed} max={goal.maxTurns} />
        <span className="num">
          {t("turns", { used: goal.turnsUsed, max: goal.maxTurns })}
        </span>
      </span>
      <Hold workspaceId={workspaceId} goal={goal} />
    </li>
  );
}

const dayOf = (at: string) =>
  new Intl.DateTimeFormat(currentLocale(), {
    day: "numeric",
    month: "long",
  }).format(new Date(at));

/** A goal that is over, quieter, with when. */
export function EndedLine({ workspaceId, goal, members }: Props) {
  return (
    <li className="relative grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-5 px-4 py-2.5 hover:bg-hover md:grid-cols-[92px_minmax(0,1fr)_auto]">
      <span className="max-md:hidden">
        <Faces ids={goal.memberIds.slice(0, 4)} members={members} />
      </span>
      <Title workspaceId={workspaceId} goal={goal} className="t2" />
      <span className="flex items-center gap-2.5">
        <GoalStateLabel goal={goal} />
        {goal.endedAt === null ? null : (
          <time
            dateTime={goal.endedAt}
            className="t3 text-[13px] max-md:hidden"
          >
            {dayOf(goal.endedAt)}
          </time>
        )}
      </span>
    </li>
  );
}
