import type { Org, SidebarMember } from "@felis/shared";
import { useTranslation } from "react-i18next";
import { AgentSelect } from "../picker/agent-select.tsx";
import { errorText } from "../settings/errors.ts";
import { useChangeOrg } from "./org-queries.ts";

/** Keyboard- and touch-accessible controls for an agent's team and manager. */
export function PlacementControls({
  workspaceId,
  member,
  org,
  members,
}: {
  workspaceId: string;
  member: SidebarMember;
  org: Org;
  members: readonly SidebarMember[];
}) {
  const { t } = useTranslation("rooms");
  const { t: tManage } = useTranslation("manage");
  const place = useChangeOrg(workspaceId);
  const current = org.places.find((entry) => entry.memberId === member.id);
  const managers = members.filter((entry) => entry.id !== member.id);
  return (
    <div className="flex flex-col gap-2.5 border-b border-line pb-3">
      <label className="field">
        <span className="label">{tManage("sections.roles")}</span>
        <select
          className="input"
          value={current?.groupId ?? ""}
          onChange={(event) =>
            place.mutate({
              kind: "place",
              memberId: member.id,
              body: {
                groupId: event.target.value || null,
                reportsTo: current?.reportsTo ?? null,
              },
            })
          }
        >
          <option value="">{t("org.nobody")}</option>
          {org.groups.map((group) => (
            <option key={group.id} value={group.id}>
              {group.name}
            </option>
          ))}
        </select>
      </label>
      <AgentSelect
        label={t("org.chief")}
        value={current?.reportsTo ?? ""}
        options={managers}
        placeholder={t("org.nobody")}
        clearable
        onChange={(value) =>
          place.mutate({
            kind: "place",
            memberId: member.id,
            body: {
              groupId: current?.groupId ?? null,
              reportsTo: value || null,
            },
          })
        }
      />
      {place.error ? (
        <p role="alert" className="text-sm text-danger">
          {errorText(place.error)}
        </p>
      ) : null}
    </div>
  );
}
