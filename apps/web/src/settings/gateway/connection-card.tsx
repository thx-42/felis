import type {
  GatewayConnection,
  GatewayNetwork,
  SidebarMember,
} from "@felis/shared";
import { useTranslation } from "react-i18next";
import { MemberAvatar } from "../../avatar/member-avatar.tsx";
import { cn } from "../../lib/cn.ts";
import type { People } from "../../manage/queries.ts";
import { Button } from "../../ui/button.tsx";
import { LineIcon } from "../../ui/line-icon.tsx";
import { glyphs } from "./glyphs.ts";
import {
  agentNameOf,
  connectionAria,
  connectionSubtitle,
  lastErrorText,
  linkOf,
  networkName,
  ownerNameOf,
  statusDot,
} from "./helpers.ts";
import { NetworkBadge } from "./network-badge.tsx";

const shell =
  "relative flex min-h-[150px] flex-col gap-3.5 overflow-hidden rounded-2xl border border-line bg-surface p-4 text-left text-ink";

function CardHeader({ connection }: { connection: GatewayConnection }) {
  const { t } = useTranslation("gateway");
  return (
    <div className="flex items-center gap-3">
      <NetworkBadge network={connection.network} size={40} />
      <span className="flex min-w-0 flex-1 flex-col">
        <strong className="truncate text-[15px] font-semibold">
          {connection.name}
        </strong>
        <span className="truncate text-[13px] text-ink-3">
          {connectionSubtitle(connection)}
        </span>
      </span>
      {connection.mode === "agent" ? (
        <span className="chip">{t("beta")}</span>
      ) : null}
    </div>
  );
}

function OverlayButton({
  label,
  onOpen,
}: {
  label: string;
  onOpen: () => void;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      onClick={onOpen}
      className="absolute inset-0 z-0 rounded-2xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
    />
  );
}

function AgentAvatar({ agent }: { agent: SidebarMember | undefined }) {
  return agent ? <MemberAvatar member={agent} size={22} /> : null;
}

function ErrorLine({
  connection,
  className,
}: {
  connection: GatewayConnection;
  className?: string;
}) {
  const { t } = useTranslation("gateway");
  return (
    <>
      <i aria-hidden="true" className={cn("dot", statusDot.error)} />
      <span className={cn("min-w-0 flex-1 truncate", className)}>
        {lastErrorText(connection) ?? t("status.error")}
      </span>
    </>
  );
}

function FooterActivity({
  connection,
  people,
  agent,
}: {
  connection: GatewayConnection;
  people: People;
  agent: SidebarMember | undefined;
}) {
  const { t } = useTranslation("gateway");
  return (
    <>
      <i
        aria-hidden="true"
        className={cn("dot", statusDot[connection.status])}
      />
      <AgentAvatar agent={agent} />
      <span className="min-w-0 truncate">
        {t("status.answers", { name: agentNameOf(connection, people) })}
      </span>
      <span className="flex-1" />
      <span className="whitespace-nowrap">
        {t("status.conversations", { count: connection.conversationCount })}
      </span>
    </>
  );
}

/** A connection an administrator manages: click opens its settings. */
export function AdminConnectionCard({
  connection,
  all,
  people,
  onOpen,
  onReconnect,
}: {
  connection: GatewayConnection;
  all: readonly GatewayConnection[];
  people: People;
  onOpen: () => void;
  onReconnect: () => void;
}) {
  const { t } = useTranslation("gateway");
  const agent = people.members.find(
    (one) => one.id === connection.agentMemberId,
  );
  const down = connection.status === "error";
  return (
    <div className={cn(shell, "hover:border-line-2 hover:bg-hover")}>
      <OverlayButton label={connectionAria(connection, all)} onOpen={onOpen} />
      <div className="pointer-events-none relative z-10 flex flex-1 flex-col gap-3.5">
        <CardHeader connection={connection} />
        <div className="mt-auto flex items-center gap-2 text-[13px] text-ink-2">
          {down ? (
            <>
              <ErrorLine connection={connection} />
              <Button
                size="sm"
                variant="secondary"
                className="pointer-events-auto"
                onClick={onReconnect}
              >
                {t("status.reconnect")}
              </Button>
            </>
          ) : (
            <FooterActivity
              connection={connection}
              people={people}
              agent={agent}
            />
          )}
        </div>
      </div>
    </div>
  );
}

/** A shared connection as a member sees it: linked, or ready to pair. */
export function SharedConnectionCard({
  connection,
  people,
  selfMemberId,
  onPair,
}: {
  connection: GatewayConnection;
  people: People;
  selfMemberId: string;
  onPair: () => void;
}) {
  const { t } = useTranslation("gateway");
  const link = linkOf(connection, selfMemberId);
  const agent = people.members.find(
    (one) => one.id === connection.agentMemberId,
  );
  const down = connection.status === "error";
  return (
    <div className={shell}>
      <CardHeader connection={connection} />
      <div className="mt-auto flex items-center gap-2 text-[13px] text-ink-2">
        {down ? (
          <>
            <i aria-hidden="true" className={cn("dot", statusDot.error)} />
            <span className="min-w-0 truncate">
              {t("status.downMember", { name: ownerNameOf(people) })}
            </span>
          </>
        ) : link ? (
          <>
            <i
              aria-hidden="true"
              className={cn("dot", statusDot[connection.status])}
            />
            <span className="min-w-0 flex-1 truncate">
              {t("status.linkedAs", { label: link.externalLabel })}
            </span>
            <AgentAvatar agent={agent} />
          </>
        ) : (
          <>
            <i aria-hidden="true" className="dot off" />
            <span className="flex-1">{t("status.notLinked")}</span>
            <Button size="sm" variant="secondary" onClick={onPair}>
              {t("status.linkAccount")}
            </Button>
          </>
        )}
      </div>
    </div>
  );
}

/** A member's own WhatsApp Agent: clicking opens its settings. */
export function PersonalConnectionCard({
  connection,
  all,
  people,
  onOpen,
}: {
  connection: GatewayConnection;
  all: readonly GatewayConnection[];
  people: People;
  onOpen: () => void;
}) {
  const agent = people.members.find(
    (one) => one.id === connection.agentMemberId,
  );
  return (
    <div className={cn(shell, "hover:border-line-2 hover:bg-hover")}>
      <OverlayButton label={connectionAria(connection, all)} onOpen={onOpen} />
      <div className="pointer-events-none relative z-10 flex flex-1 flex-col gap-3.5">
        <CardHeader connection={connection} />
        <div className="mt-auto flex items-center gap-2 text-[13px] text-ink-2">
          {connection.status === "error" ? (
            <ErrorLine connection={connection} />
          ) : (
            <FooterActivity
              connection={connection}
              people={people}
              agent={agent}
            />
          )}
        </div>
      </div>
    </div>
  );
}

/** One of the six networks an administrator can add, with how many exist. */
export function AddNetworkCard({
  network,
  count,
  onAdd,
}: {
  network: GatewayNetwork;
  count: number;
  onAdd: () => void;
}) {
  const { t } = useTranslation("gateway");
  return (
    <button
      type="button"
      onClick={onAdd}
      className="flex items-center gap-3 rounded-xl border border-line-2 border-dashed p-3 text-left text-ink hover:bg-surface"
    >
      <NetworkBadge network={network} size={32} />
      <span className="flex min-w-0 flex-1 flex-col">
        <strong className="text-sm font-semibold">
          {networkName(network)}
        </strong>
        <span className="text-[13px] text-ink-3">
          {count > 0
            ? t("sections.connectedCount", { count })
            : t(`networks.${network}.hint`)}
        </span>
      </span>
      <LineIcon d={glyphs.plus} className="size-4 flex-none text-ink-3" />
    </button>
  );
}
