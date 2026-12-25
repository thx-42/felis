import type { GoalDetail, GoalLink } from "@felis/shared";
import { Link, useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { NewGoalDialog } from "./goal-dialogs.tsx";
import { inChargeOf } from "./goal-people.tsx";

type Props = { workspaceId: string; goal: GoalDetail };

/** Asks for what comes next: a new goal that starts from this one's result. */
export function FollowButton({ workspaceId, goal }: Props) {
  const { t } = useTranslation("goals");
  const navigate = useNavigate();
  const [asking, setAsking] = useState(false);
  if (!goal.mayManage) return null;
  return (
    <>
      <button
        type="button"
        className="m-bt m-go m-sm"
        onClick={() => setAsking(true)}
      >
        {t("follow.title")}
      </button>
      {asking ? (
        <NewGoalDialog
          workspaceId={workspaceId}
          after={goal}
          inCharge={inChargeOf(goal)}
          onLaunched={({ id }) =>
            void navigate({
              to: "/w/$workspaceId/goals/$goalId",
              params: { workspaceId, goalId: id },
            })
          }
          onClose={() => setAsking(false)}
        />
      ) : null}
    </>
  );
}

/** The goal it goes on from, and those that went on from it. */
export function GoalLinks({ workspaceId, goal }: Props) {
  const { t } = useTranslation("goals");
  const line = (label: string, links: readonly GoalLink[]) =>
    links.length > 0 ? (
      <p className="m-gmt">
        {label}{" "}
        {links.map(({ id, title }, index) => (
          <span key={id}>
            {index > 0 ? ", " : null}
            <Link
              className="text-accent"
              to="/w/$workspaceId/goals/$goalId"
              params={{ workspaceId, goalId: id }}
            >
              {title}
            </Link>
          </span>
        ))}
      </p>
    ) : null;
  return (
    <>
      {line(t("follow.after"), goal.after ? [goal.after] : [])}
      {line(t("follow.next"), goal.next)}
    </>
  );
}
