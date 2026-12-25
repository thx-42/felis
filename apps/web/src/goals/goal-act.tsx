import type { GoalDetail, SidebarMember } from "@felis/shared";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { MemberAvatar } from "../avatar/member-avatar.tsx";
import { Switch } from "../kit/controls.tsx";
import { errorText } from "../settings/errors.ts";
import { GoalAsk } from "./goal-ask.tsx";
import { Criteria } from "./goal-bits.tsx";
import { EditGoalDialog } from "./goal-dialogs.tsx";
import { FollowButton } from "./goal-follow.tsx";
import { HandOver } from "./goal-hand.tsx";
import { inChargeOf, useGoalPeople } from "./goal-people.tsx";
import { GoalPhrase } from "./goal-phrase.tsx";
import type { useGoalAction } from "./goal-queries.ts";
import { ReopenButton } from "./goal-reopen.tsx";
import { isGoing, isOver, rootPart } from "./goal-state.ts";
import { StopGoal } from "./goal-stop.tsx";

type Action = ReturnType<typeof useGoalAction>;
type Props = {
  workspaceId: string;
  goal: GoalDetail;
  members: readonly SidebarMember[];
  action: Action;
};

/** Launch it, change it or refuse it; and never be asked again. */
function Decision({ workspaceId, goal, action, members }: Props) {
  const { t } = useTranslation("goals");
  const [always, setAlways] = useState(false);
  const [editing, setEditing] = useState(false);
  const trusted = members.find((one) => one.id === goal.trustMemberId);
  return (
    <>
      <div className="m-flx m-gbt">
        <button
          type="button"
          className="m-bt m-go m-sm"
          disabled={action.isPending}
          onClick={() => action.mutate({ kind: "launch", always })}
        >
          {t("launch")}
        </button>
        <button
          type="button"
          className="m-bt m-sm"
          onClick={() => setEditing(true)}
        >
          {t("edit")}
        </button>
        <button
          type="button"
          className="m-bt m-sm"
          disabled={action.isPending}
          onClick={() => action.mutate({ kind: "refuse" })}
        >
          {t("refuse")}
        </button>
      </div>
      {trusted ? (
        <div className="m-row">
          <span className="m-tx">
            {t("always", { name: trusted.displayName })}
          </span>
          <Switch
            label={t("always", { name: trusted.displayName })}
            checked={always}
            onChange={setAlways}
          />
        </div>
      ) : null}
      {editing ? (
        <EditGoalDialog
          workspaceId={workspaceId}
          goal={goal}
          onClose={() => setEditing(false)}
        />
      ) : null}
    </>
  );
}

/**
 * All of what a human launches, as it was written: once launched, the agents
 * take it for their order. Plain text, so that no formatting hides a word.
 */
export function Written({ goal }: { goal: GoalDetail }) {
  const { t } = useTranslation("goals");
  const root = rootPart(goal);
  return (
    <>
      <p className="m-goal-said mt-[13px]! mb-[13px]!">{root.objective}</p>
      <b className="font-semibold">{t("reachedWhen")}</b>
      <Criteria list={root.criteria} />
    </>
  );
}

/** What an agent set for itself, or another proposed to it. */
function ToLaunch(props: Props & { whole: boolean }) {
  const { workspaceId, goal, members, action, whole } = props;
  const { t } = useTranslation("goals");
  const { options } = useGoalPeople(workspaceId);
  const { status, memberId } = rootPart(goal);
  const owner = members.find((one) => one.id === memberId);
  const name = owner?.displayName ?? "";
  const mine = status === "approval" && goal.mayManage;
  return (
    <>
      <p className="m-gq">
        <MemberAvatar member={owner} size={26} />
        <span>
          {t(mine ? "setMine" : status === "refused" ? "wasRefused" : "setBy", {
            name,
          })}
        </span>
      </p>
      {whole ? <Written goal={goal} /> : null}
      {mine ? (
        <>
          <div className="-mt-[13px] mb-[13px]">
            <GoalPhrase
              inCharge={inChargeOf(goal)}
              maxTurns={goal.maxTurns}
              effort={goal.effort}
              options={options}
              onChange={({ inCharge, maxTurns, effort }) => {
                const [kind, id = ""] = (inCharge ?? "").split(":");
                action.mutate({
                  kind: "change",
                  body: {
                    ...(maxTurns !== undefined && { maxTurns }),
                    ...(effort !== undefined && { effort }),
                    ...(id && {
                      assignee:
                        kind === "group"
                          ? { kind: "group", groupId: id }
                          : { kind: "member", memberId: id },
                    }),
                  },
                });
              }}
            />
          </div>
          <Decision {...props} />
        </>
      ) : null}
    </>
  );
}

/** Out of turns, or stopped by an error: the human says whether it goes on. */
function Held({ workspaceId, goal, members, action }: Props) {
  const { t } = useTranslation("goals");
  const root = rootPart(goal);
  const turns = goal.paused === "turns";
  const more = (count: number, look: string) => (
    <button
      type="button"
      className={look}
      disabled={action.isPending}
      onClick={() => action.mutate({ kind: "resume", addTurns: count })}
    >
      {t("moreTurns", { count })}
    </button>
  );
  return (
    <>
      <p className="m-gq [overflow-wrap:anywhere]">
        {turns ? t("heldTurns") : t("heldError", { error: goal.error ?? "" })}
      </p>
      {goal.mayManage ? (
        <div className="m-flx m-gbt">
          {turns ? (
            <>
              {more(10, "m-bt m-go m-sm")}
              {more(40, "m-bt m-sm")}
            </>
          ) : (
            <>
              <button
                type="button"
                className="m-bt m-go m-sm"
                disabled={action.isPending}
                onClick={() => action.mutate({ kind: "resume" })}
              >
                {t("relaunch")}
              </button>
              <HandOver
                workspaceId={workspaceId}
                from={members.find((one) => one.id === root.memberId)}
                action={action}
              />
            </>
          )}
          <StopGoal action={action} />
        </div>
      ) : null}
    </>
  );
}

/** Reached or stopped: said once, with the way to ask for more. */
function Ended({ workspaceId, goal, members }: Props) {
  const { t } = useTranslation("goals");
  const root = rootPart(goal);
  const done = root.status === "done";
  return (
    <>
      <p className="m-gq">
        <MemberAvatar
          member={members.find((one) => one.id === root.memberId)}
          size={34}
          mood={done ? "happy" : undefined}
        />
        <span>
          {done ? t("doneIn", { count: goal.turnsUsed }) : t("stopText")}
        </span>
      </p>
      <div className="m-flx m-gbt">
        {done ? <FollowButton workspaceId={workspaceId} goal={goal} /> : null}
        <ReopenButton workspaceId={workspaceId} goal={goal} />
      </div>
    </>
  );
}

/** Each deleted agent that still had a part, and who takes it over (D-240). */
function Gone({ workspaceId, goal, members, action }: Props) {
  const { t } = useTranslation("goals");
  return goneFrom(goal, members).map((one) => (
    <div key={one.id}>
      <p className="m-gq">{t("goneAgent", { name: one.displayName })}</p>
      <HandOver workspaceId={workspaceId} from={one} action={action} />
    </div>
  ));
}

function goneFrom(goal: GoalDetail, members: readonly SidebarMember[]) {
  if (!goal.mayManage || !isGoing(rootPart(goal).status)) return [];
  return members.filter(
    (one) =>
      one.retired &&
      goal.parts.some(
        (part) => part.memberId === one.id && !isOver(part.status),
      ),
  );
}

/** Whether a goal has something to say or to ask beside its progress. */
export function hasAct(goal: GoalDetail, members: readonly SidebarMember[]) {
  return (
    !isGoing(rootPart(goal).status) ||
    goal.paused === "turns" ||
    goal.paused === "error" ||
    goal.parts.some((part) => part.asks) ||
    goneFrom(goal, members).length > 0
  );
}

function Asked({ workspaceId, goal, members }: Props) {
  const { t } = useTranslation("goals");
  return goal.parts.map((part) => {
    if (!part.asks) return null;
    const member = members.find((one) => one.id === part.memberId);
    return part.asks.mine ? (
      <GoalAsk
        key={part.id}
        workspaceId={workspaceId}
        threadId={part.asks.threadId}
        member={member}
      />
    ) : (
      <p key={part.id} className="m-gq">
        <MemberAvatar member={member} size={26} />
        <span>{t("ask.others", { name: member?.displayName ?? "" })}</span>
      </p>
    );
  });
}

/** What a goal waits for, answered on the spot: from the list, its page or a conversation. */
export function GoalAct({
  whole = true,
  ...props
}: Props & {
  /** Its page already says the objective and the criteria. */
  whole?: boolean;
}) {
  const { goal, action } = props;
  const { status } = rootPart(goal);
  const held = goal.paused === "turns" || goal.paused === "error";
  return (
    <>
      {status === "done" || status === "stopped" ? (
        <Ended {...props} />
      ) : !isGoing(status) ? (
        <ToLaunch {...props} whole={whole} />
      ) : held ? (
        <Held {...props} />
      ) : (
        <Asked {...props} />
      )}
      <Gone {...props} />
      {action.error ? (
        <p role="alert" className="mt-2! text-danger!">
          {errorText(action.error)}
        </p>
      ) : null}
    </>
  );
}
