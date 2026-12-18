import {
  editsRole,
  ledTeam,
  lockedTeamOf,
  type Role,
  rankOf,
  roleRank,
  rolesOf,
} from "@felis/shared";
import { useTranslation } from "react-i18next";
import { MemberAvatar } from "../avatar/member-avatar.tsx";
import { cn } from "../lib/cn.ts";
import { GroupHead, SetCard } from "../settings/kit.tsx";
import { Line, Tick } from "./parts.tsx";
import type { People } from "./queries.ts";
import { giving, refusalText, type T } from "./refusal.ts";

/** Under a name: what stands in the way, the team it leaves, its other roles. */
function hintOf(t: T, people: People, role: Role, memberId: string): string {
  const { book, self } = people;
  const { refusal, leaves } = giving(book, {
    actor: self,
    target: memberId,
    role,
  });
  const held = role.memberIds.includes(memberId);
  const others = rolesOf(book, memberId)
    .filter((one) => one.id !== role.id && one.id !== leaves?.id)
    .map((one) => one.name)
    .join(", ");
  // On a role one cannot change at all, the page already says why.
  const why = refusal && !role.locked && editsRole(book, self, role);
  return [
    why ? refusalText(t, refusal, people.nameOf(memberId)) : "",
    leaves && !refusal ? t("leaves", { team: leaves.name }) : "",
    others && held ? t("members.also", { roles: others }) : others,
  ]
    .filter(Boolean)
    .join(" · ");
}

export function RoleMembers({
  people,
  role,
  disabled,
  onGive,
}: {
  people: People;
  role: Role;
  disabled: boolean;
  onGive: (memberId: string, held: boolean) => void;
}) {
  const { t } = useTranslation("manage");
  const { book, self } = people;
  return (
    <section className="flex flex-col">
      <GroupHead title={t("sections.members")} />
      <SetCard className="min-h-0 gap-0 divide-y divide-line p-1.5">
        {people.members.map((member) => {
          const held = role.memberIds.includes(member.id);
          const { refusal } = giving(book, {
            actor: self,
            target: member.id,
            role,
          });
          return (
            <Line
              key={member.id}
              face={<MemberAvatar member={member} size={32} />}
              name={member.displayName}
              hint={hintOf(t, people, role, member.id)}
            >
              {role.team && role.chiefMemberId === member.id ? (
                <span className="chip accent">{t("chief.label")}</span>
              ) : null}
              <Tick
                label={member.displayName}
                on={held}
                disabled={disabled || refusal !== undefined}
                onChange={(on) => onGive(member.id, on)}
              />
            </Line>
          );
        })}
      </SetCard>
    </section>
  );
}

function reachNote(
  t: T,
  people: People,
  role: Role,
  chief: string | null,
  at: number,
  id: string,
): { on: boolean; note: string } {
  const { book } = people;
  const held = lockedTeamOf(book, id);
  if (held) {
    return { on: false, note: t("refusal.teamLocked", { team: held.name }) };
  }
  const rank = rankOf(book, id);
  const on = chief ? ledTeam(book, chief, id) !== undefined : rank > at;
  if (on) return { on, note: t("reach.yes") };
  if (chief && !role.memberIds.includes(id)) {
    return { on, note: t("reach.outside") };
  }
  return {
    on,
    note:
      rank === at
        ? t("reach.same")
        : t("reach.above", { role: book.roles[rank]?.name ?? "" }),
  };
}

/** Whom the role lets one change, agent by agent, and why not the others. */
export function RoleReach({ people, role }: { people: People; role: Role }) {
  const { t } = useTranslation("manage");
  const { book } = people;
  const chief = role.team ? role.chiefMemberId : null;
  if (role.locked || (role.team ? chief === null : !role.rights.agents)) {
    return null;
  }
  const at = roleRank(book, role.id);
  const rows = people.members
    .filter((member) => member.kind === "agent" && member.id !== chief)
    .map((member) => ({
      member,
      ...reachNote(t, people, role, chief, at, member.id),
    }));
  return (
    <section className="flex flex-col">
      <GroupHead
        title={
          chief
            ? t("reach.chiefTitle", { name: people.nameOf(chief) })
            : t("reach.title")
        }
      />
      <SetCard className="min-h-0 gap-0 p-1.5">
        <ul className="flex flex-col gap-0.5">
          {rows.map((row) => (
            <li
              key={row.member.id}
              className={cn(
                "flex items-center gap-2.5 rounded-sm px-2.5 py-2 text-sm",
                !row.on && "opacity-45",
              )}
            >
              <MemberAvatar member={row.member} size={28} />
              <span className="min-w-0 flex-1 truncate">
                {row.member.displayName}
              </span>
              <span className="ml-auto text-right text-[13px] text-ink-3">
                {row.note}
              </span>
            </li>
          ))}
        </ul>
      </SetCard>
    </section>
  );
}
