import {
  type ApplyGatewayCard,
  type GatewayCard,
  type GatewayOverview,
  gatewayCardSchema,
} from "@felis/shared";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { type FormEvent, useState } from "react";
import { useTranslation } from "react-i18next";
import { api } from "../lib/api.ts";
import { usePeople } from "../manage/queries.ts";
import { errorText } from "../settings/errors.ts";
import { gatewayKey, useGatewayOverview } from "../settings/gateway/api.ts";
import { LinkStep } from "../settings/gateway/link-step.tsx";
import { NetworkBadge } from "../settings/gateway/network-badge.tsx";
import type { WizardForm } from "../settings/gateway/types.ts";
import {
  buildCreateInput,
  initialForm,
} from "../settings/gateway/wizard-model.ts";
import { buildNetworkSteps } from "../settings/gateway/wizard-steps.tsx";
import { Button } from "../ui/button.tsx";
import { Card, CardTitle } from "../ui/card.tsx";

type Props = {
  card: GatewayCard;
  workspaceId: string;
  messageId: string;
  agentName: string;
};

function useAccept(workspaceId: string, messageId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: ApplyGatewayCard) =>
      api(
        `/api/messages/${encodeURIComponent(messageId)}/gateway-card`,
        gatewayCardSchema,
        { body },
      ),
    onSettled: () =>
      queryClient.invalidateQueries({ queryKey: gatewayKey(workspaceId) }),
  });
}

/** The steps of the settings wizard, the tokens typed here go to the vault. */
function Steps({
  card,
  workspaceId,
  messageId,
  agentName,
  overview,
}: Props & { overview: GatewayOverview }) {
  const { t } = useTranslation("gateway");
  const people = usePeople(workspaceId);
  const accept = useAccept(workspaceId, messageId);
  const [form, setForm] = useState<WizardForm>(() =>
    initialForm({ network: card.network }, overview, []),
  );
  if (people === undefined) return null;
  const patch = (change: Partial<WizardForm>) =>
    setForm((current) => ({ ...current, ...change }));
  const steps = buildNetworkSteps(card.network, {
    t,
    form,
    patch,
    reconnect: undefined,
    overview,
    people,
    agentName,
    vaultName: undefined,
  });
  const secrets = buildCreateInput(card.network, form).secrets;
  const missing =
    secrets === undefined ||
    (card.network === "slack" && Object.keys(secrets).length < 2);
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (secrets) accept.mutate({ secrets });
  };
  return (
    <form className="flex flex-col gap-4" onSubmit={submit}>
      <ol className="flex flex-col gap-4">
        {steps.map((step, index) => (
          <li key={step.id} className="flex gap-3">
            <span className="mono t3 w-5 shrink-0 pt-0.5 text-sm">
              {index + 1}
            </span>
            <div className="flex min-w-0 flex-1 flex-col gap-2 text-sm">
              <p className="font-medium">{step.title}</p>
              {step.content}
            </div>
          </li>
        ))}
      </ol>
      {accept.error ? (
        <p role="alert" className="text-sm text-danger">
          {errorText(accept.error)}
        </p>
      ) : null}
      <Button
        type="submit"
        variant="accent"
        className="self-start"
        disabled={accept.isPending || missing}
      >
        {accept.isPending ? t("card.connecting") : t("card.connect")}
      </Button>
    </form>
  );
}

/** Once accepted: the pairing code, then the linked account. */
function Pairing({
  connectionId,
  workspaceId,
  overview,
}: {
  connectionId: string;
  workspaceId: string;
  overview: GatewayOverview;
}) {
  const { t } = useTranslation("gateway");
  const connection = overview.connections.find(
    (one) => one.id === connectionId,
  );
  if (!connection) {
    return <p className="t3 text-sm">{t("card.gone")}</p>;
  }
  const linked = connection.links.some(
    (link) => link.memberId === overview.selfMemberId,
  );
  if (linked) {
    return (
      <p role="status" className="text-sm">
        {t("card.linked", { name: connection.name })}
      </p>
    );
  }
  if (connection.status === "error") {
    return (
      <p role="alert" className="text-sm text-danger">
        {t("card.failed")}
      </p>
    );
  }
  return (
    <div className="flex flex-col gap-2 text-sm">
      <LinkStep
        workspaceId={workspaceId}
        connection={connection}
        overview={overview}
      />
    </div>
  );
}

/** An agent's offer to answer from a messaging app, set up in the chat (D-357). */
export function GatewayCardView(props: Props) {
  const { t } = useTranslation("gateway");
  const { card, workspaceId } = props;
  const overview = useGatewayOverview(workspaceId);
  return (
    <Card className="mt-2 flex max-w-2xl flex-col gap-3 p-4">
      <div className="flex items-center gap-3">
        <NetworkBadge network={card.network} />
        <CardTitle className="text-sm font-semibold">
          {t("card.title", {
            network: t(`networks.${card.network}.name`),
            agent: props.agentName,
          })}
        </CardTitle>
      </div>
      {card.reason ? <p className="text-sm">{card.reason}</p> : null}
      {overview.data === undefined ? null : card.applied ? (
        <Pairing
          connectionId={card.applied}
          workspaceId={workspaceId}
          overview={overview.data}
        />
      ) : (
        <Steps {...props} overview={overview.data} />
      )}
    </Card>
  );
}
