import {
  type GroupColor,
  type RoleBook,
  rankOf,
  type SidebarMember,
} from "@felis/shared";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useRoleBook } from "../manage/queries.ts";
import { useStatuses } from "../presence/queries.ts";
import { MemberRow } from "./member-row.tsx";
import { stillHere } from "./present.ts";
import { ProfileCard } from "./profile-card.tsx";
import "../org/org-tree.css";

export type Section = {
  key: string;
  title: string;
  members: readonly SidebarMember[];
  color?: GroupColor;
};

type Titles = { owner: string; humans: string; agents: string; none: string };

/**
 * As Discord lists its roles (D-244): the owner, then everyone under their
 * highest role, a team's chief first, then those without any. Before there are
 * roles: the humans, then the agents.
 */
export function memberSections(
  members: readonly SidebarMember[],
  book: RoleBook | undefined,
  titles: Titles,
): Section[] {
  const here = stillHere(members);
  if (!book?.roles.length) {
    const ofKind = (kind: SidebarMember["kind"]) =>
      here.filter((member) => member.kind === kind);
    return [
      { key: "humans", title: titles.humans, members: ofKind("human") },
      { key: "agents", title: titles.agents, members: ofKind("agent") },
    ];
  }
  const ranked = (rank: number) =>
    here.filter((member) => rankOf(book, member.id) === rank);
  return [
    { key: "owner", title: titles.owner, members: ranked(-1) },
    ...book.roles.map((role, rank) => ({
      key: role.id,
      title: role.name,
      color: role.color,
      members: ranked(rank).sort(
        (a, b) =>
          Number(b.id === role.chiefMemberId) -
          Number(a.id === role.chiefMemberId),
      ),
    })),
    { key: "none", title: titles.none, members: ranked(book.roles.length) },
  ];
}

function SectionTitle({ section }: { section: Section }) {
  return (
    <li className="mt-3 mb-1 first:mt-0">
      <h3 className="eyebrow flex items-center gap-1.5 px-2.5">
        {section.color ? (
          <span
            aria-hidden
            className={`org-${section.color} org-dot h-2.5 w-2.5 rounded-full`}
          />
        ) : null}
        {section.title} — {section.members.length}
      </h3>
    </li>
  );
}

export function MembersList({
  members,
  workspaceId,
}: {
  members: readonly SidebarMember[];
  workspaceId?: string;
}) {
  const [selected, setSelected] = useState<SidebarMember>();
  const { t } = useTranslation(["rooms", "manage"]);
  const statuses = useStatuses(workspaceId);
  const book = useRoleBook(workspaceId).data;
  const chiefs = new Set(
    book?.roles.flatMap(({ chiefMemberId }) => chiefMemberId ?? []),
  );
  const sections = memberSections(members, book, {
    owner: t("manage:roles.owner"),
    humans: t("rooms:membersList.humans"),
    agents: t("rooms:membersList.agents"),
    none: t("manage:roles.none"),
  });
  return (
    <div className="p-2">
      <h2 className="sr-only">{t("rooms:membersList.title")}</h2>
      {members.length === 0 ? (
        <p className="px-2.5 py-2 text-sm text-ink-3">
          {t("rooms:membersList.empty")}
        </p>
      ) : (
        // One list, so that a row changing section keeps its menu open.
        <ul>
          {sections
            .filter((section) => section.members.length > 0)
            .flatMap((section) => [
              <SectionTitle key={`section-${section.key}`} section={section} />,
              ...section.members.map((member) => (
                <MemberRow
                  key={member.id}
                  member={member}
                  status={statuses?.[member.id]}
                  workspaceId={workspaceId}
                  onSelect={setSelected}
                  chief={chiefs.has(member.id)}
                />
              )),
            ])}
        </ul>
      )}
      {selected === undefined ? null : (
        <ProfileCard
          member={selected}
          status={statuses?.[selected.id]}
          {...(workspaceId === undefined ? {} : { workspaceId })}
          onClose={() => setSelected(undefined)}
        />
      )}
    </div>
  );
}
