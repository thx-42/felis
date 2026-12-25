import type { Org, SidebarMember } from "@felis/shared";
import { useTranslation } from "react-i18next";
import { skin } from "../kit/hue.ts";
import { errorText } from "../settings/errors.ts";
import { Select } from "../ui/select.tsx";
import { MemberFace } from "./agent-face.tsx";
import { groupHue } from "./group-hue.ts";
import { useChangeOrg } from "./org-queries.ts";

/** A list at the end of a line, never wider than half of it. */
export const pickClass = "w-auto max-w-[55%] flex-none";

/** One line of settings: what it is, and the choice at its right. */
export function Setting({
  name,
  hint,
  children,
}: {
  name: string;
  hint?: string | undefined;
  children: React.ReactNode;
}) {
  return (
    <div className="m-row">
      <span className="m-tx">
        {name}
        {hint ? <p>{hint}</p> : null}
      </span>
      {children}
    </div>
  );
}

/** An agent's group and whom it answers to. */
export function AgentPlace({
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
  const place = useChangeOrg(workspaceId);
  const current = org.places.find((one) => one.memberId === member.id);
  const groupId = current?.groupId ?? null;
  const reportsTo = current?.reportsTo ?? null;
  const group = org.groups.find((one) => one.id === groupId);
  const led = group !== undefined && group.chiefMemberId !== member.id;
  const none = { id: "", label: t("org.nobody") };
  const move = (body: { groupId: string | null; reportsTo: string | null }) =>
    place.mutate({ kind: "place", memberId: member.id, body });
  return (
    <div className="m-box">
      <Setting name={t("org.group.title")}>
        <Select
          className={pickClass}
          label={t("org.group.title")}
          value={groupId ?? ""}
          options={[
            { ...none, label: t("team.noGroup") },
            ...org.groups.map((one) => ({
              id: one.id,
              label: one.name,
              icon: (
                <span
                  className="m-gdot"
                  style={skin({ h: groupHue[one.color] })}
                />
              ),
            })),
          ]}
          onChange={(id) => move({ groupId: id || null, reportsTo })}
        />
      </Setting>
      <Setting
        name={t("team.answersTo")}
        hint={led ? t("team.chiefDecides", { group: group.name }) : undefined}
      >
        <Select
          className={pickClass}
          label={t("team.answersTo")}
          value={reportsTo ?? ""}
          disabled={led}
          options={[
            none,
            ...members
              .filter((one) => one.id !== member.id)
              .map((one) => ({
                id: one.id,
                label: one.displayName,
                icon: <MemberFace member={one} size={24} />,
              })),
          ]}
          onChange={(id) => move({ groupId, reportsTo: id || null })}
        />
      </Setting>
      {place.error ? (
        <p role="alert" className="m-formerr">
          {errorText(place.error)}
        </p>
      ) : null}
    </div>
  );
}
