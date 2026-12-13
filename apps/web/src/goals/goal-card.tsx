import type { GoalCard, GoalDetail, SidebarMember } from "@felis/shared";
import { Link } from "@tanstack/react-router";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useSidebar } from "../app-views/queries.ts";
import { cn } from "../lib/cn.ts";
import { useOrg } from "../org/org-queries.ts";
import { errorText } from "../settings/errors.ts";
import { Button } from "../ui/button.tsx";
import {
  Criteria,
  Faces,
  FlagIcon,
  GoalStateLabel,
  inChargeName,
  TurnsBar,
} from "./goal-bits.tsx";
import { EditGoalDialog } from "./goal-dialogs.tsx";
import { turnChoices } from "./goal-fields.tsx";
import { useGoal, useGoalAction } from "./goal-queries.ts";
import { isGoing, rootPart, summaryOf } from "./goal-state.ts";

type Action = ReturnType<typeof useGoalAction>;
type Props = { workspaceId: string; goal: GoalDetail };

const option =
  "btn btn-sm aria-pressed:border-accent aria-pressed:bg-hover aria-pressed:text-ink";

/** Alone or with the group it leads, and how many turns at most. */
function Choices({ workspaceId, goal, action }: Props & { action: Action }) {
  const { t } = useTranslation("goals");
  const members = useSidebar(workspaceId).data?.members ?? [];
  const org = useOrg(workspaceId).data;
  const { memberId } = rootPart(goal);
  const name = members.find((one) => one.id === memberId)?.displayName ?? "";
  const led = (org?.groups ?? []).filter(
    (group) => group.chiefMemberId === memberId,
  );
  const team = (groupId: string) =>
    (org?.places ?? [])
      .filter((place) => place.groupId === groupId)
      .map((place) => place.memberId);
  const change = (body: Parameters<Action["mutate"]>[0] & { kind: "change" }) =>
    action.mutate(body);
  const turns = [...new Set([...turnChoices, goal.maxTurns])].sort(
    (left, right) => left - right,
  );
  return (
    <div className="flex flex-wrap gap-x-8 gap-y-3">
      <fieldset>
        <legend className="label mb-1.5">{t("givenTo")}</legend>
        <div className="flex flex-wrap gap-1.5">
          {led.map((group) => (
            <button
              key={group.id}
              type="button"
              className={option}
              aria-pressed={goal.groupId === group.id}
              onClick={() =>
                change({
                  kind: "change",
                  body: { assignee: { kind: "group", groupId: group.id } },
                })
              }
            >
              <Faces ids={team(group.id)} members={members} size={18} />
              {group.name}
            </button>
          ))}
          <button
            type="button"
            className={option}
            aria-pressed={goal.groupId === null}
            onClick={() =>
              change({
                kind: "change",
                body: { assignee: { kind: "member", memberId } },
              })
            }
          >
            <Faces ids={[memberId]} members={members} size={18} />
            {t("alone", { name })}
          </button>
        </div>
      </fieldset>
      <fieldset>
        <legend className="label mb-1.5">{t("maxTurns")}</legend>
        <div className="flex gap-1.5">
          {turns.map((maxTurns) => (
            <button
              key={maxTurns}
              type="button"
              className={cn(option, "num")}
              aria-pressed={goal.maxTurns === maxTurns}
              onClick={() => change({ kind: "change", body: { maxTurns } })}
            >
              {maxTurns}
            </button>
          ))}
        </div>
      </fieldset>
    </div>
  );
}

/** Launch it, change it or refuse it; and never be asked again. */
export function Decision({
  workspaceId,
  goal,
  action,
  members,
}: Props & { action: Action; members: readonly SidebarMember[] }) {
  const { t } = useTranslation("goals");
  const [always, setAlways] = useState(false);
  const [editing, setEditing] = useState(false);
  const trusted = members.find((one) => one.id === goal.trustMemberId);
  return (
    <footer className="flex flex-wrap items-center gap-2 border-t border-line px-4 py-3">
      <Button
        variant="accent"
        size="sm"
        disabled={action.isPending}
        onClick={() => action.mutate({ kind: "launch", always })}
      >
        {t("launch")}
      </Button>
      <Button variant="secondary" size="sm" onClick={() => setEditing(true)}>
        {t("edit")}
      </Button>
      <Button
        variant="ghost"
        size="sm"
        disabled={action.isPending}
        onClick={() => action.mutate({ kind: "refuse" })}
      >
        {t("refuse")}
      </Button>
      {trusted ? (
        <label className="t2 ml-auto flex items-center gap-2 text-[13px]">
          <input
            type="checkbox"
            className="accent-accent"
            checked={always}
            onChange={() => setAlways(!always)}
          />
          {t("always", { name: trusted.displayName })}
        </label>
      ) : null}
      {editing ? (
        <EditGoalDialog
          workspaceId={workspaceId}
          goal={goal}
          onClose={() => setEditing(false)}
        />
      ) : null}
    </footer>
  );
}

/** Once launched: who is on it, the turns, and the way to its page. */
function Progress({ workspaceId, goal, action }: Props & { action: Action }) {
  const { t } = useTranslation("goals");
  const root = rootPart(goal);
  return (
    <footer className="flex flex-wrap items-center gap-2 border-t border-line px-4 py-3">
      <Link
        to="/w/$workspaceId/goals/$goalId"
        params={{ workspaceId, goalId: goal.id }}
        className="btn btn-sm"
      >
        {t("open")}
      </Link>
      {goal.mayManage && isGoing(root.status) ? (
        <PauseButton goal={goal} action={action} quiet />
      ) : null}
    </footer>
  );
}

/** Holds the goal, or lets it go on; out of turns, it gets some more. */
export function PauseButton({
  goal,
  action,
  quiet = false,
}: {
  goal: GoalDetail;
  action: Action;
  quiet?: boolean;
}) {
  const { t } = useTranslation("goals");
  const more = goal.paused === "turns" ? 20 : undefined;
  return (
    <Button
      variant={quiet ? "ghost" : "secondary"}
      size="sm"
      disabled={action.isPending}
      onClick={() =>
        action.mutate(
          goal.paused === null
            ? { kind: "pause" }
            : { kind: "resume", ...(more && { addTurns: more }) },
        )
      }
    >
      {goal.paused === null
        ? t("pause")
        : more
          ? t("moreTurns", { count: more })
          : t("resume")}
    </Button>
  );
}

/**
 * All of what a human launches, as it was written: once launched, the agents
 * take it for their order. Plain text, so that no formatting hides a word.
 */
function Objective({ text }: { text: string }) {
  const { t } = useTranslation("goals");
  return (
    <div>
      <span className="label">{t("objective")}</span>
      <p className="mt-1.5 whitespace-pre-wrap text-sm [overflow-wrap:anywhere]">
        {text}
      </p>
    </div>
  );
}

function Body({ workspaceId, goal }: Props) {
  const { t } = useTranslation("goals");
  const action = useGoalAction(workspaceId, goal.id);
  const members = useSidebar(workspaceId).data?.members ?? [];
  const groups = useOrg(workspaceId).data?.groups ?? [];
  const root = rootPart(goal);
  const deciding = root.status === "approval" && goal.mayManage;
  const started = isGoing(root.status) || root.status === "done";
  const { memberIds } = summaryOf(goal);
  const charge = { groupId: goal.groupId, memberId: root.memberId };
  return (
    <>
      <div className="relative flex flex-col gap-3 px-4 pb-4">
        <h3 className="text-md font-semibold [overflow-wrap:anywhere]">
          {root.title}
        </h3>
        {started ? null : (
          <>
            <Objective text={root.objective} />
            <div>
              <span className="label">{t("reachedWhen")}</span>
              <Criteria list={root.criteria} />
            </div>
          </>
        )}
        {deciding ? (
          <Choices workspaceId={workspaceId} goal={goal} action={action} />
        ) : (
          <div className="t2 flex items-center gap-3 text-[13px]">
            <Faces ids={memberIds} members={members} />
            {started ? (
              <>
                <TurnsBar used={goal.turnsUsed} max={goal.maxTurns} />
                <span className="num">
                  {t("turns", { used: goal.turnsUsed, max: goal.maxTurns })}
                </span>
              </>
            ) : (
              inChargeName(charge, members, groups)
            )}
          </div>
        )}
        {action.error ? (
          <p role="alert" className="text-[13px] text-danger">
            {errorText(action.error)}
          </p>
        ) : null}
      </div>
      {deciding ? (
        <Decision
          workspaceId={workspaceId}
          goal={goal}
          action={action}
          members={members}
        />
      ) : started ? (
        <Progress workspaceId={workspaceId} goal={goal} action={action} />
      ) : null}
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
  return (
    <section
      aria-label={t("goal")}
      className="card relative mt-2 mb-4 max-w-2xl overflow-hidden"
    >
      <span className="fade fade-down o-10 [--fade:var(--accent)]" />
      <header className="t2 relative flex items-center gap-2 px-4 pt-3.5 pb-2 text-[13px]">
        <FlagIcon />
        {t("goal")}
        <span className="flex-1" />
        {goal ? (
          <GoalStateLabel goal={summaryOf(goal)} mine={goal.mayManage} />
        ) : null}
      </header>
      {goal ? (
        <Body workspaceId={workspaceId} goal={goal} />
      ) : (
        <div className="relative px-4 pb-4">
          <h3 className="text-md font-semibold">{card.title}</h3>
          {error ? (
            <p className="t3 mt-1 text-[13px]">{errorText(error)}</p>
          ) : null}
        </div>
      )}
    </section>
  );
}
