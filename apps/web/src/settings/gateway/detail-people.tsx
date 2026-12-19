import type {
  GatewayConnection,
  GatewayOverview,
  SidebarMember,
} from "@felis/shared";
import { useTranslation } from "react-i18next";
import { MemberAvatar } from "../../avatar/member-avatar.tsx";
import { cn } from "../../lib/cn.ts";
import { Button } from "../../ui/button.tsx";
import { LineIcon } from "../../ui/line-icon.tsx";
import { glyphs } from "./glyphs.ts";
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
    <li className="flex min-h-[54px] items-center gap-3 px-3.5 py-2">
      <MemberAvatar member={member} size={28} />
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="truncate text-sm font-medium">
          {member.displayName}
          {self ? ` ${t("detail.youSuffix")}` : ""}
        </span>
        <span className="truncate text-[13px] text-ink-3">
          {link ? link.externalLabel : t("detail.notLinkedYet")}
        </span>
      </span>
      <i aria-hidden="true" className={cn("dot", link ? "" : "off")} />
      {link && canUnlink ? (
        <button
          type="button"
          className="icon-btn disabled:opacity-50"
          disabled={unlinking}
          aria-label={unlinkLabel}
          title={unlinkLabel}
          onClick={() => onUnlink(member.id)}
        >
          <LineIcon d={glyphs.cross} className="size-4" />
        </button>
      ) : null}
    </li>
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
    <section className="flex flex-col gap-2">
      <div className="flex min-h-7 items-center gap-2.5">
        <h2 className="text-sm font-semibold">{t("detail.whoCanTalk")}</h2>
        <span className="flex-1" />
        {selfLink ? null : (
          <Button size="sm" variant="secondary" onClick={onPair}>
            <LineIcon d={glyphs.link} className="size-4" />
            {t("detail.linkMyAccount")}
          </Button>
        )}
      </div>
      <ul className="flex list-none flex-col divide-y divide-line overflow-hidden rounded-2xl border border-line bg-surface p-0">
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
      </ul>
      <p className="mt-1 text-[13px] text-ink-3">{t("detail.whoHint")}</p>
    </section>
  );
}
