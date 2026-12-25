import type { GoalDetail, GoalPart, SidebarMember } from "@felis/shared";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { MemberAvatar } from "../avatar/member-avatar.tsx";
import { Markdown } from "../chat/markdown.tsx";
import { skin } from "../kit/hue.ts";
import { Icon } from "../kit/icon.tsx";
import { cn } from "../lib/cn.ts";
import { Criteria, memberHue } from "./goal-bits.tsx";
import { HandOver } from "./goal-hand.tsx";
import type { useGoalAction } from "./goal-queries.ts";
import { isGoing, isOver, partState, rootPart } from "./goal-state.ts";

type Action = ReturnType<typeof useGoalAction>;

/** How far under the goal a part is, to shift it on the page. */
function depthOf(goal: GoalDetail, part: GoalPart): number {
  const parent = goal.parts.find((one) => one.id === part.parentId);
  return parent ? depthOf(goal, parent) + 1 : 0;
}

/** Each part under the one that gave it. */
function ordered(goal: GoalDetail, parentId: string): GoalPart[] {
  return goal.parts
    .filter((one) => one.parentId === parentId)
    .flatMap((one) => [one, ...ordered(goal, one.id)]);
}

/** What was asked of one agent, and what it handed back. */
function Details({ part }: { part: GoalPart }) {
  const { t } = useTranslation("goals");
  return (
    <div className="mt-2 mb-[13px] ml-[52px] grid gap-[13px] text-[15px] text-ink-2 [overflow-wrap:anywhere]">
      <p className="whitespace-pre-wrap">{part.objective}</p>
      <Criteria list={part.criteria} />
      {part.report === null ? null : (
        <div>
          <b>{t("report")}</b>
          <Markdown text={part.report} />
        </div>
      )}
    </div>
  );
}

function Part({
  goal,
  part,
  members,
  action,
}: {
  goal: GoalDetail;
  part: GoalPart;
  members: readonly SidebarMember[];
  action: Action;
}) {
  const { t } = useTranslation("goals");
  const [open, setOpen] = useState(false);
  const member = members.find((one) => one.id === part.memberId);
  const { key, look } = partState(part);
  const root = part.parentId === null;
  const alone = goal.parts.length === 1;
  const steered = goal.mayManage && isGoing(rootPart(goal).status);
  const inside = (
    <>
      <MemberAvatar member={member} size={42} writing={part.working} />
      <span className="m-gr min-w-0">
        <b>
          {member?.displayName}
          {root && !alone ? <small> {t("leads")}</small> : null}
        </b>
        {root ? null : <span>{part.title}</span>}
        <em>{t(`part.${key}`)}</em>
      </span>
    </>
  );
  return (
    <li
      className={cn("m-gp", look)}
      style={{
        ...skin({ h: memberHue(member) }),
        marginLeft: `${Math.max(0, depthOf(goal, part) - 1) * 13}px`,
      }}
    >
      {root && !steered ? (
        <div className="m-flx">{inside}</div>
      ) : (
        <button
          type="button"
          className="m-flx"
          aria-expanded={open}
          onClick={() => setOpen(!open)}
        >
          {inside}
          <Icon name={open ? "down" : "go"} />
        </button>
      )}
      {open && !root ? <Details part={part} /> : null}
      {open && steered && !isOver(part.status) ? (
        <div className="mt-2 ml-[52px]">
          <HandOver
            workspaceId={goal.workspaceId}
            from={member}
            action={action}
          />
        </div>
      ) : null}
    </li>
  );
}

/** Who is on the goal, what each one took, and where they are. */
export function GoalTeam({
  goal,
  members,
  action,
}: {
  goal: GoalDetail;
  members: readonly SidebarMember[];
  action: Action;
}) {
  const root = rootPart(goal);
  return (
    <ul className="m-0 list-none p-0">
      {[root, ...ordered(goal, root.id)].map((part) => (
        <Part key={part.id} {...{ goal, part, members, action }} />
      ))}
    </ul>
  );
}
