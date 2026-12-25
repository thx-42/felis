import type {
  GoalCriterion,
  GoalSummary,
  OrgGroup,
  SidebarMember,
} from "@felis/shared";
import { useTranslation } from "react-i18next";
import { MemberAvatar } from "../avatar/member-avatar.tsx";
import { Pill } from "../kit/bits.tsx";
import { hueFor } from "../kit/hash-hue.ts";
import { skin } from "../kit/hue.ts";
import { Icon } from "../kit/icon.tsx";
import { cn } from "../lib/cn.ts";
import { goalState } from "./goal-state.ts";

export function FlagIcon({ size = 14 }: { size?: number }) {
  return (
    <span className="inline-grid flex-none" style={{ width: size }}>
      <Icon name="flag" className="size-full!" />
    </span>
  );
}

/** The colour a goal or an agent's share takes: its cat's. */
export const memberHue = (member: SidebarMember | undefined) =>
  member?.appearance?.hue ?? hueFor(member?.id ?? "");

/** What says the goal is reached, each ticked once it was checked. */
export function Criteria({ list }: { list: readonly GoalCriterion[] }) {
  const { t } = useTranslation("goals");
  return (
    <ul className="m-gcr list-none p-0">
      {list.map((one) => (
        <li key={one.id} className={cn("flex gap-[11px]", one.met && "m-met")}>
          {one.met ? (
            <i role="img" aria-label={t("met")}>
              <Icon name="ok" />
            </i>
          ) : (
            <i />
          )}
          <span>
            {one.text}
            {one.note === null || one.met ? null : <small>{one.note}</small>}
          </span>
        </li>
      ))}
    </ul>
  );
}

const shownTurns = 20;

/** The turns taken, as pixels, then in figures. */
export function TurnsBar({ used, max }: { used: number; max: number }) {
  const { t } = useTranslation("goals");
  const cells = Math.min(max, shownTurns);
  return (
    <>
      <span className="m-tpx" aria-hidden="true">
        {Array.from({ length: cells }, (_, index) => (
          <i
            // biome-ignore lint/suspicious/noArrayIndexKey: identical marks, never reordered
            key={index}
            className={cn(index < (used / max) * cells && "m-f")}
          />
        ))}
      </span>
      <small className="m-tag">{t("turns", { used, max })}</small>
    </>
  );
}

/** « At work », « Needs you »… */
export function GoalStateLabel({
  goal,
  mine = false,
}: {
  goal: Pick<GoalSummary, "status" | "paused" | "asks">;
  /** The reader is the one who may launch it. */
  mine?: boolean;
}) {
  const { t } = useTranslation("goals");
  const { key, tone } = goalState(goal);
  return (
    <Pill tone={tone}>
      {mine && key === "approval" ? t("state.approvalMine") : t(`state.${key}`)}
    </Pill>
  );
}

/** The faces of a team, one over the other. */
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
    <span className="m-fcs m-st3">
      {ids.map((id) => {
        const member = members.find((one) => one.id === id);
        return (
          <span
            key={id}
            title={member?.displayName}
            className="m-av"
            style={skin({ s: size })}
          >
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
