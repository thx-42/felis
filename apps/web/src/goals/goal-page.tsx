import type { GoalDetail, SidebarMember } from "@felis/shared";
import { type ReactNode, useState } from "react";
import { useTranslation } from "react-i18next";
import { useSidebar } from "../app-views/queries.ts";
import { MentionsProvider } from "../chat/mentions.tsx";
import { cn } from "../lib/cn.ts";
import { useOrg } from "../org/org-queries.ts";
import { errorText } from "../settings/errors.ts";
import { Criteria, TurnsBar } from "./goal-bits.tsx";
import { GoalCardView } from "./goal-card.tsx";
import { GoalDeals } from "./goal-deals.tsx";
import { GoalDone } from "./goal-done.tsx";
import { GoalEnd } from "./goal-end.tsx";
import { GoneAgents } from "./goal-gone.tsx";
import { GoalHeader } from "./goal-header.tsx";
import { useGoal, useGoalAction } from "./goal-queries.ts";
import { rootPart } from "./goal-state.ts";
import { GoalTalk } from "./goal-talk.tsx";
import { GoalTeam } from "./goal-team.tsx";

/** What is wanted, when it is reached, and the turns spent on it. */
function Band({ goal }: { goal: GoalDetail }) {
  const { t } = useTranslation("goals");
  const root = rootPart(goal);
  return (
    <section className="relative grid flex-none gap-x-8 gap-y-4 overflow-hidden border-b border-line px-5 py-4 max-md:max-h-[40%] max-md:overflow-y-auto md:grid-cols-[1.2fr_1fr_180px]">
      <span
        className={cn(
          "fade fade-down o-15",
          root.status === "done"
            ? "[--fade:var(--ok)]"
            : "[--fade:var(--accent)]",
        )}
      />
      <div className="relative">
        <span className="label">{t("objective")}</span>
        <p className="mt-1 max-h-40 overflow-y-auto whitespace-pre-wrap [overflow-wrap:anywhere]">
          {root.objective}
        </p>
      </div>
      <div className="relative">
        <span className="label">{t("reachedWhen")}</span>
        <Criteria list={root.criteria} />
      </div>
      <div className="relative">
        <span className="label">{t("turnsLabel")}</span>
        <p className="num mt-0.5 mb-2 text-[26px] leading-tight">
          {goal.turnsUsed}
          <span className="t3 text-md"> / {goal.maxTurns}</span>
        </p>
        <span className="flex">
          <TurnsBar used={goal.turnsUsed} max={goal.maxTurns} />
        </span>
      </div>
    </section>
  );
}

/** Why it does not go on by itself, when a human has to act. */
function Held({ goal }: { goal: GoalDetail }) {
  const { t } = useTranslation("goals");
  if (goal.paused !== "turns" && goal.paused !== "error") return null;
  return (
    <p
      role="status"
      className="flex-none border-b border-line px-5 py-2.5 text-sm [overflow-wrap:anywhere]"
    >
      {goal.paused === "turns"
        ? t("heldTurns")
        : t("heldError", { error: goal.error ?? "" })}
    </p>
  );
}

const tabs = ["team", "talk", "deals"] as const;
type Tab = (typeof tabs)[number];

/** Three columns side by side; on a phone, one at a time. */
function Columns({ children }: { children: Record<Tab, ReactNode> }) {
  const { t } = useTranslation("goals");
  const [tab, setTab] = useState<Tab>("talk");
  const shown = (name: Tab) => (tab === name ? "" : "max-md:hidden");
  return (
    <>
      <div className="flex-none border-b border-line px-4 py-2 md:hidden">
        <div className="seg">
          {tabs.map((name) => (
            <button
              key={name}
              type="button"
              aria-pressed={tab === name}
              className={tab === name ? "on" : ""}
              onClick={() => setTab(name)}
            >
              {t(name)}
            </button>
          ))}
        </div>
      </div>
      <div className="grid min-h-0 flex-1 md:grid-cols-[minmax(220px,280px)_minmax(0,1fr)_minmax(240px,320px)]">
        <div
          className={cn(
            "min-h-0 overflow-y-auto p-5 md:border-r md:border-line",
            shown("team"),
          )}
        >
          {children.team}
        </div>
        <div className={cn("flex min-h-0 min-w-0 flex-col", shown("talk"))}>
          {children.talk}
        </div>
        <div
          className={cn(
            "min-h-0 overflow-y-auto p-5 md:border-l md:border-line",
            shown("deals"),
          )}
        >
          {children.deals}
        </div>
      </div>
    </>
  );
}

function Launched({
  workspaceId,
  goal,
  members,
}: {
  workspaceId: string;
  goal: GoalDetail;
  members: readonly SidebarMember[];
}) {
  const groups = useOrg(workspaceId).data?.groups ?? [];
  const action = useGoalAction(workspaceId, goal.id);
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <GoalHeader workspaceId={workspaceId} goal={goal} action={action} />
      {action.error ? (
        <p role="alert" className="px-5 py-2 text-[13px] text-danger">
          {errorText(action.error)}
        </p>
      ) : null}
      {rootPart(goal).status === "done" ? (
        <GoalDone
          workspaceId={workspaceId}
          goal={goal}
          members={members}
          groups={groups}
          action={action}
        />
      ) : (
        <>
          <Band goal={goal} />
          <Held goal={goal} />
          <GoneAgents
            goal={goal}
            members={members}
            groups={groups}
            action={action}
          />
          <Columns>
            {{
              team: <GoalTeam goal={goal} members={members} groups={groups} />,
              talk: (
                <>
                  <GoalEnd workspaceId={workspaceId} goal={goal} />
                  <GoalTalk
                    workspaceId={workspaceId}
                    goal={goal}
                    members={members}
                    action={action}
                  />
                </>
              ),
              deals: <GoalDeals goal={goal} members={members} />,
            }}
          </Columns>
        </>
      )}
    </div>
  );
}

/** A goal: its team, what they say and what they agreed on (D-232). */
export function GoalPage({
  workspaceId,
  goalId,
}: {
  workspaceId: string;
  goalId: string;
}) {
  const { t } = useTranslation("common");
  const { data: goal, error } = useGoal(workspaceId, goalId);
  const members = useSidebar(workspaceId).data?.members ?? [];
  const groups = useOrg(workspaceId).data?.groups;
  if (!goal) {
    return (
      <p role={error ? "alert" : undefined} className="t3 p-7 text-sm">
        {error ? errorText(error) : t("loading")}
      </p>
    );
  }
  const root = rootPart(goal);
  const waiting = ["proposed", "approval", "refused"].includes(root.status);
  const { title, objective, criteria } = root;
  return (
    <MentionsProvider value={{ members, workspaceId, groups }}>
      {waiting ? (
        <div className="mx-auto w-full max-w-2xl overflow-y-auto p-5">
          <GoalCardView
            workspaceId={workspaceId}
            card={{
              kind: "goal",
              goalId,
              title,
              objective,
              criteria: criteria.map((one) => one.text),
            }}
          />
        </div>
      ) : (
        <Launched workspaceId={workspaceId} goal={goal} members={members} />
      )}
    </MentionsProvider>
  );
}
