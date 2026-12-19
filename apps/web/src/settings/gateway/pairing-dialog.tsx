import type { GatewayConnection, GatewayOverview } from "@felis/shared";
import { useEffect } from "react";
import { useTranslation } from "react-i18next";
import type { People } from "../../manage/queries.ts";
import { Button } from "../../ui/button.tsx";
import { errorText } from "../errors.ts";
import { useCreatePairingCode } from "./api.ts";
import { connectionLabel, networkName, pairingWho } from "./helpers.ts";
import { GatewayDialog } from "./modal.tsx";
import { NetworkBadge } from "./network-badge.tsx";
import { CodeBlock, SuccessNote, Waiting } from "./wizard-parts.tsx";

export function PairingDialog({
  workspaceId,
  connection,
  overview,
  people,
  onClose,
  onRefresh,
}: {
  workspaceId: string;
  connection: GatewayConnection;
  overview: GatewayOverview;
  people: People;
  onClose: () => void;
  onRefresh: () => Promise<unknown>;
}) {
  const { t } = useTranslation("gateway");
  const pair = useCreatePairingCode(workspaceId);
  const { mutate } = pair;
  useEffect(() => {
    mutate(connection.id);
  }, [mutate, connection.id]);
  const current =
    overview.connections.find((one) => one.id === connection.id) ?? connection;
  const linked = current.links.some(
    (link) => link.memberId === overview.selfMemberId,
  );
  const label = connectionLabel(connection, overview.connections);
  const title = t("pairing.title", { label });
  const agentName = people.nameOf(connection.agentMemberId) || connection.name;
  return (
    <GatewayDialog narrow label={title} onClose={onClose}>
      <div className="flex min-h-0 flex-col">
        <div className="flex flex-col gap-4 p-6">
          <div className="flex items-center gap-3">
            <NetworkBadge network={connection.network} size={36} />
            <h2 className="h2 min-w-0">{title}</h2>
          </div>
          {linked ? (
            <SuccessNote>
              {t("pairing.done", {
                agent: agentName,
                network: networkName(connection.network),
              })}
            </SuccessNote>
          ) : (
            <>
              <p className="text-sm text-ink-2">
                {t("pairing.prompt", {
                  who: pairingWho(connection, overview, t),
                })}
              </p>
              {pair.data ? <CodeBlock code={pair.data.code} /> : null}
              {pair.error ? (
                <p role="alert" className="text-sm text-danger">
                  {errorText(pair.error)}
                </p>
              ) : null}
              {pair.isPending || pair.data ? (
                <Waiting
                  label={t("pairing.waiting")}
                  hint={pair.data ? t("pairing.valid10Min") : undefined}
                />
              ) : null}
            </>
          )}
        </div>
        <footer className="flex justify-end gap-2 border-line border-t px-5 py-3.5">
          {linked ? (
            <Button variant="accent" onClick={onClose}>
              {t("wizard.done")}
            </Button>
          ) : (
            <>
              <Button variant="ghost" onClick={onClose}>
                {t("wizard.cancel")}
              </Button>
              <Button
                variant="accent"
                disabled={pair.isPending}
                onClick={() => void onRefresh()}
              >
                {t("wizard.sentCode")}
              </Button>
            </>
          )}
        </footer>
      </div>
    </GatewayDialog>
  );
}
