import type {
  GatewayConnection,
  GatewayOverview,
  SidebarMember,
} from "@felis/shared";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { MemberAvatar } from "../../avatar/member-avatar.tsx";
import { cn } from "../../lib/cn.ts";
import { Button } from "../../ui/button.tsx";
import { LineIcon } from "../../ui/line-icon.tsx";
import { errorText } from "../errors.ts";
import { useInviteGatewayGuest, useRevokeGatewayGuest } from "./api.ts";
import { glyphs } from "./glyphs.ts";
import { GuestInviteDialog } from "./guest-invite-dialog.tsx";
import { canInviteGuest, linkOf, pairingWho } from "./helpers.ts";

type Guest = NonNullable<GatewayConnection["guests"]>[number];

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

function GuestRow({
  guest,
  canRevoke,
  revoking,
  onRevoke,
}: {
  guest: Guest;
  canRevoke: boolean;
  revoking: boolean;
  onRevoke: () => void;
}) {
  const { t } = useTranslation("gateway");
  const revokeLabel = t("detail.guestRevoke", { name: guest.externalLabel });
  return (
    <li className="flex min-h-[54px] items-center gap-3 px-3.5 py-2">
      <span className="flex size-7 flex-none items-center justify-center rounded-full border border-line bg-raised text-ink-3">
        <LineIcon d={glyphs.user} className="size-4" />
      </span>
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="truncate text-sm font-medium">
          {guest.externalLabel}
        </span>
        <span className="truncate text-[13px] text-ink-3">
          {t("detail.guestTag")}
        </span>
      </span>
      {canRevoke ? (
        <button
          type="button"
          className="icon-btn disabled:opacity-50"
          disabled={revoking}
          aria-label={revokeLabel}
          title={revokeLabel}
          onClick={onRevoke}
        >
          <LineIcon d={glyphs.cross} className="size-4" />
        </button>
      ) : null}
    </li>
  );
}

function GuestRows({
  workspaceId,
  connectionId,
  guests,
  canRevoke,
}: {
  workspaceId: string;
  connectionId: string;
  guests: readonly Guest[];
  canRevoke: boolean;
}) {
  const revoke = useRevokeGatewayGuest(workspaceId);
  return (
    <>
      {guests.map((guest) => (
        <GuestRow
          key={guest.id}
          guest={guest}
          canRevoke={canRevoke}
          revoking={revoke.isPending}
          onRevoke={() => revoke.mutate({ connectionId, guestId: guest.id })}
        />
      ))}
      {revoke.error ? (
        <li role="alert" className="px-3.5 py-2 text-sm text-danger">
          {errorText(revoke.error)}
        </li>
      ) : null}
    </>
  );
}

function GuestInvite({
  workspaceId,
  connection,
  overview,
}: {
  workspaceId: string;
  connection: GatewayConnection;
  overview: GatewayOverview;
}) {
  const { t } = useTranslation("gateway");
  const invite = useInviteGatewayGuest(workspaceId);
  const [open, setOpen] = useState(false);
  if (!canInviteGuest(connection, overview)) return null;
  const start = () => {
    invite.reset();
    setOpen(true);
    invite.mutate(connection.id);
  };
  const close = () => {
    setOpen(false);
    invite.reset();
  };
  return (
    <>
      <Button size="sm" variant="secondary" onClick={start}>
        <LineIcon d={glyphs.plus} className="size-4" />
        {t("detail.inviteGuest")}
      </Button>
      {open ? (
        <GuestInviteDialog
          who={pairingWho(connection, overview, t)}
          code={invite.data?.code}
          pending={invite.isPending}
          error={invite.error}
          onClose={close}
        />
      ) : null}
    </>
  );
}

/** Everyone in the workspace, with who linked their external account. */
export function WhoCanTalk({
  workspaceId,
  connection,
  overview,
  humans,
  unlinking,
  onPair,
  onUnlink,
}: {
  workspaceId: string;
  connection: GatewayConnection;
  overview: GatewayOverview;
  humans: readonly SidebarMember[];
  unlinking: boolean;
  onPair: () => void;
  onUnlink: (memberId: string) => void;
}) {
  const { t } = useTranslation("gateway");
  const selfLink = linkOf(connection, overview.selfMemberId);
  const guests = connection.guests ?? [];
  return (
    <section className="flex flex-col gap-2">
      <div className="flex min-h-7 flex-wrap items-center gap-2.5">
        <h2 className="text-sm font-semibold">{t("detail.whoCanTalk")}</h2>
        <span className="flex-1" />
        <GuestInvite
          workspaceId={workspaceId}
          connection={connection}
          overview={overview}
        />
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
        <GuestRows
          workspaceId={workspaceId}
          connectionId={connection.id}
          guests={guests}
          canRevoke={overview.canManage}
        />
      </ul>
      <p className="mt-1 text-[13px] text-ink-3">{t("detail.whoHint")}</p>
    </section>
  );
}
