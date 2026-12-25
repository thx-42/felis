import type {
  GatewayConnection,
  GatewayNetwork,
  GatewayOverview,
} from "@felis/shared";
import { gatewayNetworks } from "@felis/shared";
import { useTranslation } from "react-i18next";
import { Box, IconTile } from "../../kit/bits.tsx";
import { Row } from "../../kit/row.tsx";
import type { People } from "../../manage/queries.ts";
import { Select } from "../../ui/select.tsx";
import { errorText } from "../errors.ts";
import { AddTile } from "../kit.tsx";
import { useSetGatewayPreference } from "./api.ts";
import {
  AddNetwork,
  ManagedConnection,
  SharedConnection,
} from "./connection-card.tsx";
import { connectionLabel, linkOf, reconnectRequest } from "./helpers.ts";
import { NetworkBadge } from "./network-badge.tsx";
import type { WizardRequest } from "./types.ts";

function NotifyCard({
  workspaceId,
  overview,
}: {
  workspaceId: string;
  overview: GatewayOverview;
}) {
  const { t } = useTranslation("gateway");
  const preference = useSetGatewayPreference(workspaceId);
  const linked = overview.connections.filter(
    (connection) =>
      connection.status === "connected" &&
      linkOf(connection, overview.selfMemberId) !== undefined,
  );
  const options = [
    { id: "felis", label: t("notify.felisOnly") },
    ...linked.map((connection) => ({
      id: connection.id,
      label: connectionLabel(connection, overview.connections),
    })),
  ];
  const current =
    overview.notifyConnectionId !== null &&
    options.some((option) => option.id === overview.notifyConnectionId)
      ? overview.notifyConnectionId
      : "felis";
  return (
    <Box>
      <Row
        lead={<IconTile name="bell" />}
        title={t("notify.title")}
        text={t("notify.hint")}
        aside={
          <Select
            label={t("notify.ariaLabel")}
            value={current}
            disabled={preference.isPending}
            options={options}
            onChange={(id) =>
              preference.mutate({ connectionId: id === "felis" ? null : id })
            }
            className="m-stsel"
          />
        }
      />
      {preference.error ? (
        <p role="alert" className="m-err">
          {errorText(preference.error)}
        </p>
      ) : null}
    </Box>
  );
}

function MemberWhatsAppCard({ onAdd }: { onAdd: () => void }) {
  const { t } = useTranslation("gateway");
  return (
    <Box>
      <AddTile
        face={<NetworkBadge network="whatsapp" size={34} />}
        title={`${t("memberWhatsAppAgent.title")} · ${t("beta")}`}
        hint={t("memberWhatsAppAgent.hint")}
        onAdd={onAdd}
      />
    </Box>
  );
}

function AddSection({
  overview,
  onAdd,
}: {
  overview: GatewayOverview;
  onAdd: (network: GatewayNetwork) => void;
}) {
  const { t } = useTranslation("gateway");
  return (
    <Box title={t("sections.addConnection")}>
      {gatewayNetworks.map((network) => (
        <AddNetwork
          key={network}
          network={network}
          count={
            overview.connections.filter((one) => one.network === network).length
          }
          onAdd={() => onAdd(network)}
        />
      ))}
    </Box>
  );
}

function ConnectionGrid({
  overview,
  people,
  onOpen,
  onPair,
  onWizard,
}: {
  overview: GatewayOverview;
  people: People;
  onOpen: (connection: GatewayConnection) => void;
  onPair: (connection: GatewayConnection) => void;
  onWizard: (request: WizardRequest) => void;
}) {
  const { t } = useTranslation("gateway");
  const { connections, canManage, selfMemberId } = overview;
  const shown = canManage
    ? connections
    : connections.filter(
        (connection) =>
          connection.ownerMemberId === null ||
          connection.ownerMemberId === selfMemberId,
      );
  if (shown.length === 0) return null;
  return (
    <Box title={t("sections.connections")}>
      {shown.map((connection) =>
        canManage ? (
          <ManagedConnection
            key={connection.id}
            connection={connection}
            all={connections}
            people={people}
            onOpen={() => onOpen(connection)}
            onReconnect={() => onWizard(reconnectRequest(connection))}
          />
        ) : connection.ownerMemberId === selfMemberId ? (
          <ManagedConnection
            key={connection.id}
            connection={connection}
            all={connections}
            people={people}
            onOpen={() => onOpen(connection)}
          />
        ) : (
          <SharedConnection
            key={connection.id}
            connection={connection}
            people={people}
            selfMemberId={selfMemberId}
            onPair={() => onPair(connection)}
          />
        ),
      )}
    </Box>
  );
}

export function GatewayOverviewView({
  workspaceId,
  overview,
  people,
  onOpen,
  onPair,
  onWizard,
}: {
  workspaceId: string;
  overview: GatewayOverview;
  people: People;
  onOpen: (connection: GatewayConnection) => void;
  onPair: (connection: GatewayConnection) => void;
  onWizard: (request: WizardRequest) => void;
}) {
  const { t } = useTranslation("gateway");
  return (
    <div>
      <p className="m-shp">{t("subtitle")}</p>
      <NotifyCard workspaceId={workspaceId} overview={overview} />
      <ConnectionGrid
        overview={overview}
        people={people}
        onOpen={onOpen}
        onPair={onPair}
        onWizard={onWizard}
      />
      {overview.canManage ? null : (
        <MemberWhatsAppCard
          onAdd={() => onWizard({ network: "whatsapp", mode: "agent" })}
        />
      )}
      {overview.canManage ? (
        <AddSection
          overview={overview}
          onAdd={(network) => onWizard({ network })}
        />
      ) : null}
    </div>
  );
}
