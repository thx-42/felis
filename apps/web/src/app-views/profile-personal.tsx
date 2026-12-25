import type { SidebarMember } from "@felis/shared";
import { Link } from "@tanstack/react-router";
import { Trans, useTranslation } from "react-i18next";
import { MemberMention } from "../avatar/member-mention.tsx";
import { useSidebar } from "./queries.ts";

/** Whose agent it is, above its name: their mention opens their profile. */
export function OwnerLine({
  member,
  owner,
  onOwner,
}: {
  member: SidebarMember;
  /** The owner as a member of this workspace, when they are in it. */
  owner: SidebarMember | undefined;
  onOwner: () => void;
}) {
  const { t } = useTranslation("rooms");
  if (member.owner === undefined) return null;
  return (
    <p className="t2 text-sm">
      <Trans
        t={t}
        i18nKey="profileCard.ownedBy"
        components={{
          owner: (
            <MemberMention
              handle={member.owner.handle}
              member={owner}
              onClick={owner === undefined ? undefined : onOwner}
            />
          ),
        }}
      />
    </p>
  );
}

/**
 * What one cannot do with someone else's agent, or with one's own where its
 * tools are not allowed: a link then leads to where to allow them.
 */
export function PersonalNote({
  member,
  onClose,
}: {
  member: SidebarMember;
  onClose: () => void;
}) {
  const { t } = useTranslation("rooms");
  const key = member.theirs
    ? "theirs"
    : member.toolsOff
      ? "toolsOff"
      : undefined;
  if (key === undefined) return null;
  return (
    <p className="t3 text-xs">
      {t(`profileCard.personal.${key}`)}
      {member.theirs && member.answersOthers === false
        ? ` ${t("profileCard.ownerOnly")}`
        : null}
      {key === "toolsOff" && member.agentId !== undefined ? (
        <>
          {" "}
          <Link
            to="/agents/$agentId"
            params={{ agentId: member.agentId }}
            search={{ tab: "answers" }}
            className="text-accent"
            onClick={onClose}
          >
            {t("profileCard.allowTools")}
          </Link>
        </>
      ) : null}
    </p>
  );
}

/** The owner of a personal agent, as a member of the workspace the card is in. */
export function useOwnerMember(
  member: SidebarMember,
  workspaceId: string | undefined,
) {
  const sidebar = useSidebar(workspaceId);
  const ownerId = member.owner?.memberId;
  if (ownerId === undefined) return undefined;
  return sidebar.data?.members.find((entry) => entry.id === ownerId);
}
