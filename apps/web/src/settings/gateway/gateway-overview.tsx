import type {
  GatewayConnection,
  GatewayNetwork,
  GatewayOverview,
} from "@felis/shared";
import { gatewayNetworks } from "@felis/shared";
import { useTranslation } from "react-i18next";
import type { People } from "../../manage/queries.ts";
import { Button } from "../../ui/button.tsx";
import { LineIcon } from "../../ui/line-icon.tsx";
import { Select } from "../../ui/select.tsx";
import { errorText } from "../errors.ts";
import { useSetGatewayPreference } from "./api.ts";
import {
  AddNetworkCard,
  AdminConnectionCard,
  PersonalConnectionCard,
  SharedConnectionCard,
} from "./connection-card.tsx";
import { glyphs } from "./glyphs.ts";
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
    <div className="flex flex-wrap items-center gap-4 rounded-2xl border border-line bg-surface px-4.5 py-4">
      <LineIcon d={glyphs.bell} className="size-5 flex-none text-ink-2" />
      <span className="flex min-w-[220px] flex-1 flex-col">
        <strong className="font-semibold">{t("notify.title")}</strong>
        <span className="text-[13px] text-ink-3">{t("notify.hint")}</span>
      </span>
      <Select
        label={t("notify.ariaLabel")}
        value={current}
        disabled={preference.isPending}
        options={options}
        onChange={(id) =>
          preference.mutate({ connectionId: id === "felis" ? null : id })
        }
        className="max-md:w-full md:w-auto md:min-w-[220px]"
      />
      {preference.error ? (
        <p role="alert" className="w-full text-sm text-danger">
          {errorText(preference.error)}
        </p>
      ) : null}
    </div>
  );
}

function MemberWhatsAppCard({ onAdd }: { onAdd: () => void }) {
  const { t } = useTranslation("gateway");
  return (
    <div className="flex flex-wrap items-center gap-4 rounded-2xl border border-line bg-surface px-4.5 py-4">
      <NetworkBadge network="whatsapp" size={32} />
      <span className="flex min-w-[220px] flex-1 flex-col">
        <strong className="flex flex-wrap items-center gap-2 font-semibold">
          {t("memberWhatsAppAgent.title")}
          <span className="chip">{t("beta")}</span>
        </strong>
        <span className="text-[13px] text-ink-3">
          {t("memberWhatsAppAgent.hint")}
        </span>
      </span>
      <Button size="sm" variant="secondary" onClick={onAdd}>
        <LineIcon d={glyphs.plus} className="size-4" />
        {t("memberWhatsAppAgent.add")}
      </Button>
    </div>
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
    <section className="flex flex-col gap-2">
      <div className="flex flex-wrap items-baseline gap-2.5">
        <h2 className="text-sm font-semibold">{t("sections.addConnection")}</h2>
        <span className="text-[13px] text-ink-3">
          {t("sections.addConnectionHint")}
        </span>
      </div>
      <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
        {gatewayNetworks.map((network) => (
          <AddNetworkCard
            key={network}
            network={network}
            count={
              overview.connections.filter((one) => one.network === network)
                .length
            }
            onAdd={() => onAdd(network)}
          />
        ))}
      </div>
    </section>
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
    <section className="flex flex-col gap-2">
      <div className="flex min-h-7 items-center gap-2.5">
        <h2 className="text-sm font-semibold">{t("sections.connections")}</h2>
        <span className="text-[13px] text-ink-3">{shown.length}</span>
      </div>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {shown.map((connection) =>
          canManage ? (
            <AdminConnectionCard
              key={connection.id}
              connection={connection}
              all={connections}
              people={people}
              onOpen={() => onOpen(connection)}
              onReconnect={() => onWizard(reconnectRequest(connection))}
            />
          ) : connection.ownerMemberId === selfMemberId ? (
            <PersonalConnectionCard
              key={connection.id}
              connection={connection}
              all={connections}
              people={people}
              onOpen={() => onOpen(connection)}
            />
          ) : (
            <SharedConnectionCard
              key={connection.id}
              connection={connection}
              people={people}
              selfMemberId={selfMemberId}
              onPair={() => onPair(connection)}
            />
          ),
        )}
      </div>
    </section>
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
    <div className="flex flex-col gap-6">
      <p className="-mt-3 text-sm text-ink-2">{t("subtitle")}</p>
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
