import type { GatewayConnection, GatewayOverview } from "@felis/shared";
import { useEffect } from "react";
import { useTranslation } from "react-i18next";
import { useCreatePairingCode } from "./api.ts";
import { pairingWho } from "./helpers.ts";
import { PairingLink } from "./pairing-code.tsx";
import { WebhookBlock } from "./whatsapp-auth-step.tsx";

/** The final wizard step: show a pairing code and wait for the message. */
export function LinkStep({
  workspaceId,
  connection,
  overview,
}: {
  workspaceId: string;
  connection: GatewayConnection;
  overview: GatewayOverview;
}) {
  const { t } = useTranslation("gateway");
  const pair = useCreatePairingCode(workspaceId);
  const { mutate } = pair;
  useEffect(() => {
    mutate(connection.id);
  }, [mutate, connection.id]);
  return (
    <>
      <PairingLink
        pairing={pair.data}
        pending={pair.isPending}
        error={pair.error}
        who={pairingWho(connection, overview, t)}
      />
      {connection.network === "whatsapp" && connection.mode === "cloud" ? (
        <WebhookBlock connectionId={connection.id} />
      ) : null}
    </>
  );
}
