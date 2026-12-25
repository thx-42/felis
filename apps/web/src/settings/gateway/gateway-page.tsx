import type { GatewayConnection, GatewayOverview } from "@felis/shared";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { SettingsPane } from "../../manage/frame.tsx";
import type { People } from "../../manage/queries.ts";
import { errorText } from "../errors.ts";
import { useGatewayOverview } from "./api.ts";
import { ConnectWizard } from "./connect-wizard.tsx";
import { ConnectionDetail } from "./connection-detail.tsx";
import { GatewayOverviewView } from "./gateway-overview.tsx";
import { agentNameOf, reconnectRequest } from "./helpers.ts";
import { PairingDialog } from "./pairing-dialog.tsx";
import type { WizardRequest } from "./types.ts";

function GatewayDialogs({
  workspaceId,
  people,
  overview,
  wizard,
  pairing,
  onCloseWizard,
  onClosePairing,
  onRefresh,
}: {
  workspaceId: string;
  people: People;
  overview: GatewayOverview;
  wizard: WizardRequest | undefined;
  pairing: GatewayConnection | undefined;
  onCloseWizard: () => void;
  onClosePairing: () => void;
  onRefresh: () => Promise<unknown>;
}) {
  const pairingConnection = pairing
    ? (overview.connections.find((one) => one.id === pairing.id) ?? pairing)
    : undefined;
  return (
    <>
      {wizard ? (
        <ConnectWizard
          key={`${wizard.network}-${wizard.mode ?? "default"}-${wizard.reconnect?.id ?? "new"}`}
          workspaceId={workspaceId}
          people={people}
          overview={overview}
          request={wizard}
          onClose={onCloseWizard}
          onRefresh={onRefresh}
        />
      ) : null}
      {pairingConnection ? (
        <PairingDialog
          workspaceId={workspaceId}
          connection={pairingConnection}
          overview={overview}
          people={people}
          onClose={onClosePairing}
          onRefresh={onRefresh}
        />
      ) : null}
    </>
  );
}

/** Workspace Settings › Gateway: connections, notifications and pairing. */
export function GatewayPage({
  workspaceId,
  people,
  onBack,
}: {
  workspaceId: string;
  people: People;
  onBack: () => void;
}) {
  const { t } = useTranslation(["gateway", "settings", "common"]);
  const query = useGatewayOverview(workspaceId);
  const overview = query.data && {
    ...query.data,
    connections: query.data.connections.map((connection) => ({
      ...connection,
      name: agentNameOf(connection, people),
    })),
  };
  const [selectedId, setSelectedId] = useState<string>();
  const [wizard, setWizard] = useState<WizardRequest>();
  const [pairing, setPairing] = useState<GatewayConnection>();
  const selected = overview?.connections.find((one) => one.id === selectedId);
  const refresh = () => query.refetch();
  const dialogs = overview ? (
    <GatewayDialogs
      workspaceId={workspaceId}
      people={people}
      overview={overview}
      wizard={wizard}
      pairing={pairing}
      onCloseWizard={() => setWizard(undefined)}
      onClosePairing={() => setPairing(undefined)}
      onRefresh={() => refresh()}
    />
  ) : null;
  if (selected && overview) {
    return (
      <>
        <ConnectionDetail
          key={selected.id}
          workspaceId={workspaceId}
          connection={selected}
          overview={overview}
          people={people}
          onBack={() => setSelectedId(undefined)}
          onReconnect={() => setWizard(reconnectRequest(selected))}
          onPair={() => setPairing(selected)}
          onDeleted={() => setSelectedId(undefined)}
        />
        {dialogs}
      </>
    );
  }
  return (
    <>
      <SettingsPane title={t("settings:menu.gateway.name")} onBack={onBack}>
        {query.isError ? (
          <p role="alert" className="m-err">
            {errorText(query.error)}
          </p>
        ) : null}
        {query.isPending ? (
          <p className="m-none">{t("common:loading")}</p>
        ) : null}
        {overview ? (
          <GatewayOverviewView
            workspaceId={workspaceId}
            overview={overview}
            people={people}
            onOpen={(connection) => setSelectedId(connection.id)}
            onPair={setPairing}
            onWizard={setWizard}
          />
        ) : null}
      </SettingsPane>
      {dialogs}
    </>
  );
}
