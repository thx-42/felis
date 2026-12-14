import {
  hasRight,
  isOwner,
  type Role,
  type RoomGrant,
  type SidebarMember,
} from "@felis/shared";
import { type ReactNode, useState } from "react";
import { useTranslation } from "react-i18next";
import { MemberAvatar } from "../avatar/member-avatar.tsx";
import { Select } from "../ui/select.tsx";
import { NewRoleDialog } from "./new-role.tsx";
import { IconBadge, RoleBadge } from "./parts.tsx";
import type { People } from "./queries.ts";

export type Subject = Pick<RoomGrant, "kind" | "id">;

/** How a member, a role or everyone shows in a room's settings. */
export function useSubjectFace(people: People) {
  const { t } = useTranslation(["manage", "rooms"]);
  const ofRole = (role: Role) => ({
    face: <RoleBadge role={role} />,
    name: role.name,
    hint: t("manage:roles.count", { count: role.memberIds.length }),
  });
  const ofMember = (member: SidebarMember) => ({
    face: <MemberAvatar member={member} size={32} />,
    name: member.displayName,
    hint: t(member.kind === "agent" ? "rooms:org.agent" : "rooms:org.human"),
  });
  return (
    subject: Subject,
  ): { face: ReactNode; name: string; hint: string } => {
    if (subject.kind === "role") {
      const kind =
        subject.id === "agent" || subject.id === "member"
          ? subject.id
          : "everyone";
      return {
        face: <IconBadge icon="everyone" />,
        name: t(`manage:permissions.${kind}.name`),
        hint: t(`manage:permissions.${kind}.hint`),
      };
    }
    const role = people.book.roles.find((one) => one.id === subject.id);
    if (subject.kind === "group" && role) return ofRole(role);
    const member = people.members.find((one) => one.id === subject.id);
    return member ? ofMember(member) : { face: null, name: "?", hint: "" };
  };
}

const create = "new:role";

/** « Add »: a role, a person or an agent not there yet, or a new role. */
export function AddSubject({
  workspaceId,
  people,
  used,
  onAdd,
}: {
  workspaceId: string;
  people: People;
  used: readonly Subject[];
  onAdd: (subject: Subject) => void;
}) {
  const { t } = useTranslation("manage");
  const [creating, setCreating] = useState(false);
  const { book, members, self } = people;
  const free = (kind: Subject["kind"], id: string) =>
    !used.some((one) => one.kind === kind && one.id === id);
  // The owner has every right whatever the rules say (D-230).
  const ofKind = (kind: "human" | "agent") =>
    members
      .filter((one) => one.kind === kind && !isOwner(book, one.id))
      .filter((one) => free("member", one.id))
      .map((one) => ({
        id: `member:${one.id}`,
        label: one.displayName,
        icon: <MemberAvatar member={one} size={24} />,
        group: t(`add.${kind}`),
      }));
  const options = [
    ...book.roles
      .filter((role) => free("group", role.id))
      .map((role) => ({
        id: `group:${role.id}`,
        label: role.name,
        icon: <RoleBadge role={role} />,
        group: t("sections.roles"),
      })),
    ...ofKind("human"),
    ...ofKind("agent"),
    ...(hasRight(book, self, "roles")
      ? [{ id: create, label: t("newRole.title"), group: t("add.other") }]
      : []),
  ];
  const pick = (value: string) => {
    if (value === create) return setCreating(true);
    const at = value.indexOf(":");
    const kind = value.slice(0, at) === "group" ? "group" : "member";
    onAdd({ kind, id: value.slice(at + 1) });
  };
  if (options.length === 0) return null;
  return (
    <>
      <Select
        label={t("add.label")}
        placeholder={t("add.label")}
        value=""
        options={options}
        onChange={pick}
        className="w-36 flex-none"
      />
      {creating ? (
        <NewRoleDialog
          workspaceId={workspaceId}
          onCreated={(id) => id && onAdd({ kind: "group", id })}
          onClose={() => setCreating(false)}
        />
      ) : null}
    </>
  );
}
