import type { SidebarMember } from "@felis/shared";
import { useTranslation } from "react-i18next";
import { AgentChecks } from "../picker/agent-checks.tsx";
import { stillHere } from "./present.ts";

/** Who is in a room: everyone, or the ticked members. */
export type Access = { restricted: boolean; ids: readonly string[] };

/** The agents that may answer a room with this access. */
export function agentsWithin(
  members: readonly SidebarMember[],
  access: Access,
): SidebarMember[] {
  return stillHere(members).filter(
    (member) =>
      member.kind === "agent" &&
      (!access.restricted || access.ids.includes(member.id)),
  );
}

export function memberIdsOf(
  members: readonly SidebarMember[],
  access: Access,
): string[] | null {
  if (!access.restricted) return null;
  // Humans stay in: this instance has one account, whoever sets the room.
  return members
    .filter((m) => m.kind === "human" || access.ids.includes(m.id))
    .map((m) => m.id);
}

export function AccessFields({
  members,
  access,
  onChange,
}: {
  members: readonly SidebarMember[];
  access: Access;
  onChange: (access: Access) => void;
}) {
  const { t } = useTranslation("rooms");
  const toggle = (id: string) =>
    onChange({
      ...access,
      ids: access.ids.includes(id)
        ? access.ids.filter((other) => other !== id)
        : [...access.ids, id],
    });
  return (
    <fieldset className="field">
      <label className="flex items-center gap-2 text-sm">
        <input
          type="checkbox"
          checked={access.restricted}
          onChange={() =>
            onChange({ ...access, restricted: !access.restricted })
          }
        />
        {t("accessFields.private")}
      </label>
      {access.restricted ? (
        <AgentChecks
          legend={t("accessFields.who")}
          hideLegend
          options={stillHere(members).map((member) => ({
            ...member,
            hint: t(`accessFields.kind.${member.kind}`),
            // Humans stay in: see memberIdsOf.
            disabled: member.kind === "human",
          }))}
          picked={members
            .filter((m) => m.kind === "human" || access.ids.includes(m.id))
            .map((m) => m.id)}
          onToggle={toggle}
        />
      ) : null}
    </fieldset>
  );
}
