import type { SidebarMember } from "@felis/shared";
import { useTranslation } from "react-i18next";
import { useOrg } from "../org/org-queries.ts";
import { useSidebar } from "./queries.ts";
import "../org/org-tree.css";

const tag =
  "inline-flex items-center gap-[5px] rounded-sm border border-line px-2 py-0.5 text-xs";

/** An agent's group and place in this workspace's chart, on its card (D-131). */
export function ProfileGroup({
  member,
  workspaceId,
}: {
  member: SidebarMember;
  workspaceId: string | undefined;
}) {
  const { t } = useTranslation("rooms");
  const org = useOrg(workspaceId).data;
  const members = useSidebar(workspaceId).data?.members ?? [];
  if (!org || member.kind !== "agent") return null;
  const nameOf = (id: string | null | undefined) =>
    members.find((entry) => entry.id === id)?.displayName;
  const place = org.places.find((entry) => entry.memberId === member.id);
  const group = org.groups.find((entry) => entry.id === place?.groupId);
  const boss = nameOf(place?.reportsTo);
  const reports = org.places
    .filter((entry) => entry.reportsTo === member.id)
    .flatMap((entry) => nameOf(entry.memberId) ?? []);
  if (!group && !boss && reports.length === 0) return null;
  const line = [
    boss && t("profileCard.reportsTo", { name: boss }),
    reports.length > 0 &&
      t("profileCard.manages", { names: reports.join(", ") }),
  ].filter(Boolean);
  return (
    <div className="flex flex-wrap items-center gap-2">
      {group ? (
        <span className={`org-${group.color} ${tag}`}>
          <span aria-hidden className="org-dot h-2.5 w-2.5 rounded-full" />
          {group.name}
        </span>
      ) : null}
      {group && group.chiefMemberId === member.id ? (
        <span className={tag}>♛ {t("org.chief")}</span>
      ) : null}
      {line.length > 0 ? (
        <small className="text-xs text-ink-3">{line.join(" · ")}</small>
      ) : null}
    </div>
  );
}
