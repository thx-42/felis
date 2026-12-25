import type { CardAssignee, OrgGroup, SidebarMember } from "@felis/shared";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { stillHere } from "../app-views/present.ts";
import { MemberAvatar } from "../avatar/member-avatar.tsx";
import { cn } from "../lib/cn.ts";
import "../org/org-tree.css";
import { keyOf } from "./board-card-tile.tsx";

/** Past this many, the others wait behind a button. */
const shownFirst = 6;

type Choice = {
  assignee: CardAssignee;
  name: string;
  member?: SidebarMember;
  group?: OrgGroup;
};

/** Agents first, then the teams, then the people. */
function choicesOf(
  members: readonly SidebarMember[],
  groups: readonly OrgGroup[],
): Choice[] {
  const here = stillHere(members).map((member) => ({
    assignee: { kind: "member" as const, memberId: member.id },
    name: member.displayName,
    member,
  }));
  return [
    ...here.filter(({ member }) => member.kind === "agent"),
    ...groups.map((group) => ({
      assignee: { kind: "group" as const, groupId: group.id },
      name: group.name,
      group,
    })),
    ...here.filter(({ member }) => member.kind === "human"),
  ];
}

/** Who works on a card: members or whole teams, a press adds or removes one. */
export function CardAssignees({
  assignees,
  members,
  groups,
  onChange,
  disabled = false,
}: {
  assignees: readonly CardAssignee[];
  members: readonly SidebarMember[];
  groups: readonly OrgGroup[];
  onChange: (assignees: CardAssignee[]) => void;
  disabled?: boolean;
}) {
  const { t } = useTranslation("rooms");
  const [all, setAll] = useState(false);
  const assigned = new Set(assignees.map(keyOf));
  const has = ({ assignee }: Choice) => assigned.has(keyOf(assignee));
  const choices = choicesOf(members, groups);
  const chosen = choices.filter(has);
  const others = choices.filter((one) => !has(one));
  const room = Math.max(0, shownFirst - chosen.length);
  const shown = all ? choices : [...chosen, ...others.slice(0, room)];
  const toggle = (one: Choice) =>
    onChange(
      has(one)
        ? assignees.filter((entry) => keyOf(entry) !== keyOf(one.assignee))
        : [...assignees, one.assignee],
    );
  return (
    <section>
      <h3 className="m-sub">{t("board.card.assignees.title")}</h3>
      <div className="m-chs">
        {shown.map((one) => (
          <button
            key={keyOf(one.assignee)}
            type="button"
            disabled={disabled}
            aria-pressed={has(one)}
            title={one.group ? t("board.card.assignees.teamHint") : undefined}
            className={cn("inline-flex items-center gap-2", has(one) && "m-on")}
            onClick={() => toggle(one)}
          >
            {one.member ? <MemberAvatar member={one.member} size={22} /> : null}
            {one.group ? (
              <span className={`org-${one.group.color}`} aria-hidden="true">
                <span className="org-dot block size-2.5 rounded-full" />
              </span>
            ) : null}
            {one.name}
          </button>
        ))}
        {shown.length < choices.length ? (
          <button
            type="button"
            className="border-dashed! text-ink-2!"
            onClick={() => setAll(true)}
          >
            {t("board.card.assignees.others", {
              count: choices.length - shown.length,
            })}
          </button>
        ) : null}
      </div>
    </section>
  );
}
