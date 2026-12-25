import type {
  GatewayConnection,
  GatewayNetwork,
  SidebarMember,
} from "@felis/shared";
import { useTranslation } from "react-i18next";
import { Pill } from "../../kit/bits.tsx";
import { Row, RowButton } from "../../kit/row.tsx";
import type { People } from "../../manage/queries.ts";
import { Button } from "../../ui/button.tsx";
import { AddTile } from "../kit.tsx";
import {
  connectionAria,
  connectionSubtitle,
  lastErrorText,
  linkOf,
  networkName,
  ownerNameOf,
} from "./helpers.ts";
import { NetworkBadge } from "./network-badge.tsx";

type Card = {
  connection: GatewayConnection;
  people: People;
};

function agentOf({ connection, people }: Card): SidebarMember | undefined {
  return people.members.find((one) => one.id === connection.agentMemberId);
}

const tones = {
  connected: "good",
  connecting: "plain",
  disconnected: "plain",
  error: "ask",
  beta_pending: "plain",
} as const satisfies Record<GatewayConnection["status"], string>;

function State({ connection }: { connection: GatewayConnection }) {
  const { t } = useTranslation("gateway");
  return connection.paused ? (
    <Pill>{t("status.paused")}</Pill>
  ) : (
    <Pill tone={tones[connection.status]}>
      {t(`status.${connection.status}`)}
    </Pill>
  );
}

/** Who answers on it, and how many talk to them there. */
function useLine({ connection, people }: Card): string {
  const { t } = useTranslation("gateway");
  return [
    connectionSubtitle(connection),
    agentOf({ connection, people })?.displayName,
    connection.conversationCount > 0
      ? t("status.conversations", { count: connection.conversationCount })
      : null,
    connection.mode === "agent" ? t("beta") : null,
  ]
    .filter(Boolean)
    .join(" · ");
}

/** A connection its owner or an administrator manages: a click opens its settings. */
export function ManagedConnection({
  connection,
  all,
  people,
  onOpen,
  onReconnect,
}: Card & {
  all: readonly GatewayConnection[];
  onOpen: () => void;
  /** For an administrator, when it went down. */
  onReconnect?: () => void;
}) {
  const { t } = useTranslation("gateway");
  const line = useLine({ connection, people });
  const down = connection.status === "error";
  return (
    <>
      <RowButton
        label={connectionAria(connection, all)}
        lead={<NetworkBadge network={connection.network} size={34} />}
        title={connection.name}
        text={down ? (lastErrorText(connection) ?? line) : line}
        aside={<State connection={connection} />}
        onClick={onOpen}
      />
      {down && onReconnect ? (
        <div className="m-flx justify-end pb-[13px]">
          <Button size="sm" onClick={onReconnect}>
            {t("status.reconnect")}
          </Button>
        </div>
      ) : null}
    </>
  );
}

/** A shared connection as a member sees it: linked, or ready to pair. */
export function SharedConnection({
  connection,
  people,
  selfMemberId,
  onPair,
}: Card & { selfMemberId: string; onPair: () => void }) {
  const { t } = useTranslation("gateway");
  const link = linkOf(connection, selfMemberId);
  const down = connection.status === "error";
  return (
    <Row
      lead={<NetworkBadge network={connection.network} size={34} />}
      title={connection.name}
      text={
        down
          ? t("status.downMember", { name: ownerNameOf(people) })
          : link
            ? t("status.linkedAs", { label: link.externalLabel })
            : t("status.notLinked")
      }
      aside={
        down || link ? (
          <State connection={connection} />
        ) : (
          <Button size="sm" onClick={onPair}>
            {t("status.linkAccount")}
          </Button>
        )
      }
    />
  );
}

/** One of the six networks an administrator can add, with how many exist. */
export function AddNetwork({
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
    <AddTile
      face={<NetworkBadge network={network} size={34} />}
      title={networkName(network)}
      hint={
        count > 0
          ? t("sections.connectedCount", { count })
          : t(`networks.${network}.hint`)
      }
      onAdd={onAdd}
    />
  );
}
