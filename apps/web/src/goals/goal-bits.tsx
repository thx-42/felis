import type {
  GoalCriterion,
  GoalSummary,
  OrgGroup,
  SidebarMember,
} from "@felis/shared";
import { useTranslation } from "react-i18next";
import { MemberAvatar } from "../avatar/member-avatar.tsx";
import { cn } from "../lib/cn.ts";
import { PixLoader } from "../ui/pix-loader.tsx";
import { goalState } from "./goal-state.ts";

export function FlagIcon({ size = 14 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.7}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className="flex-none"
    >
      <path d="M6 21V4M6 5h11l-2.5 4L17 13H6" />
    </svg>
  );
}

/** What says the goal is reached, each ticked once it was checked. */
export function Criteria({ list }: { list: readonly GoalCriterion[] }) {
  const { t } = useTranslation("goals");
  return (
    <ul className="m-0 mt-1.5 flex list-none flex-col gap-1.5 p-0 text-sm">
      {list.map((one) => (
        <li key={one.id} className="flex items-start gap-2.5">
          <span
            className={cn(
              "mt-[3px] grid size-4 flex-none place-items-center rounded-[5px] border text-[11px] leading-none",
              one.met ? "border-ok text-ok" : "border-line-2",
            )}
          >
            {one.met ? (
              <span role="img" aria-label={t("met")}>
                ✓
              </span>
            ) : null}
          </span>
          <span className="min-w-0 [overflow-wrap:anywhere]">
            {one.text}
            {one.note === null ? null : (
              <small className="t3 block text-xs">{one.note}</small>
            )}
          </span>
        </li>
      ))}
    </ul>
  );
}

export function TurnsBar({ used, max }: { used: number; max: number }) {
  return (
    <span className="bar accent h-1 min-w-12 flex-1">
      <i style={{ width: `${Math.min(100, (used / max) * 100)}%` }} />
    </span>
  );
}

/** « At work », « Needs you »…, with its dot or the working pixels. */
export function GoalStateLabel({
  goal,
  mine = false,
  className,
}: {
  goal: Pick<GoalSummary, "status" | "paused" | "asks">;
  /** The reader is the one who may launch it. */
  mine?: boolean;
  className?: string;
}) {
  const { t } = useTranslation("goals");
  const state = goalState(goal);
  return (
    <span
      className={cn(
        "t2 inline-flex flex-none items-center gap-1.5 text-[13px] font-normal",
        className,
      )}
    >
      {state.dot === "busy" ? (
        <PixLoader />
      ) : (
        <span className={cn("dot", state.dot)} aria-hidden="true" />
      )}
      {mine && state.key === "approval"
        ? t("state.approvalMine")
        : t(`state.${state.key}`)}
    </span>
  );
}

export function Faces({
  ids,
  members,
  size = 22,
}: {
  ids: readonly string[];
  members: readonly SidebarMember[];
  size?: number;
}) {
  return (
    <span className="inline-flex flex-none items-center gap-0.5">
      {ids.map((id) => {
        const member = members.find((one) => one.id === id);
        return (
          <span key={id} title={member?.displayName} className="inline-flex">
            <MemberAvatar member={member} size={size} />
            <span className="sr-only">{member?.displayName}</span>
          </span>
        );
      })}
    </span>
  );
}

/** The group a goal was given to, else the agent in charge. */
export function inChargeName(
  goal: { groupId: string | null; memberId: string },
  members: readonly SidebarMember[],
  groups: readonly OrgGroup[],
): string {
  const group = groups.find((one) => one.id === goal.groupId);
  const member = members.find((one) => one.id === goal.memberId);
  return group?.name ?? member?.displayName ?? "";
}
