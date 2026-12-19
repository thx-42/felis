import type { GatewayConnection, GatewayOverview } from "@felis/shared";
import { useEffect } from "react";
import { useTranslation } from "react-i18next";
import { errorText } from "../errors.ts";
import { useCreatePairingCode } from "./api.ts";
import { pairingWho } from "./helpers.ts";
import { WebhookBlock } from "./whatsapp-auth-step.tsx";
import { CodeBlock, Waiting } from "./wizard-parts.tsx";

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
      <p className="text-ink-2">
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
      {connection.network === "whatsapp" && connection.mode === "cloud" ? (
        <WebhookBlock connectionId={connection.id} />
      ) : null}
    </>
  );
}
