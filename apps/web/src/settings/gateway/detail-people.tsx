import type {
  GatewayConnection,
  GatewayOverview,
  SidebarMember,
} from "@felis/shared";
import { useTranslation } from "react-i18next";
import { MemberAvatar } from "../../avatar/member-avatar.tsx";
import { IconButton } from "../../kit/bits.tsx";
import { Row } from "../../kit/row.tsx";
import { Button } from "../../ui/button.tsx";
import { GroupHead } from "../kit.tsx";
import { linkOf } from "./helpers.ts";

function PersonRow({
  connection,
  member,
  self,
  canUnlink,
  unlinking,
  onUnlink,
}: {
  connection: GatewayConnection;
  member: SidebarMember;
  self: boolean;
  canUnlink: boolean;
  unlinking: boolean;
  onUnlink: (memberId: string) => void;
}) {
  const { t } = useTranslation("gateway");
  const link = linkOf(connection, member.id);
  const unlinkLabel = t("detail.unlink", { name: member.displayName });
  return (
    <Row
      lead={<MemberAvatar member={member} size={32} />}
      title={`${member.displayName}${self ? ` ${t("detail.youSuffix")}` : ""}`}
      text={link ? link.externalLabel : t("detail.notLinkedYet")}
      aside={
        link && canUnlink ? (
          <IconButton
            name="x"
            label={unlinkLabel}
            disabled={unlinking}
            onClick={() => onUnlink(member.id)}
          />
        ) : null
      }
    />
  );
}

/** Everyone in the workspace, with who linked their external account. */
export function WhoCanTalk({
  connection,
  overview,
  humans,
  unlinking,
  onPair,
  onUnlink,
}: {
  connection: GatewayConnection;
  overview: GatewayOverview;
  humans: readonly SidebarMember[];
  unlinking: boolean;
  onPair: () => void;
  onUnlink: (memberId: string) => void;
}) {
  const { t } = useTranslation("gateway");
  const selfLink = linkOf(connection, overview.selfMemberId);
  return (
    <section>
      <GroupHead
        title={t("detail.whoCanTalk")}
        action={
          selfLink ? null : (
            <Button size="sm" onClick={onPair}>
              {t("detail.linkMyAccount")}
            </Button>
          )
        }
      />
      <div className="m-box">
        {humans.map((human) => (
          <PersonRow
            key={human.id}
            connection={connection}
            member={human}
            self={human.id === overview.selfMemberId}
            canUnlink={overview.canManage || human.id === overview.selfMemberId}
            unlinking={unlinking}
            onUnlink={onUnlink}
          />
        ))}
      </div>
      <p className="m-hint2">{t("detail.whoHint")}</p>
    </section>
  );
}
