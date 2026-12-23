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
import { CardError, CardPan } from "./card-pan.tsx";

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
    <form onSubmit={submit}>
      <ol className="m-wst">
        {steps.map((step, index) => (
          <li key={step.id}>
            <i aria-hidden="true">{index + 1}</i>
            <div>
              <b>{step.title}</b>
              {step.content}
            </div>
          </li>
        ))}
      </ol>
      <CardError error={accept.error} />
      <Button
        type="submit"
        variant="accent"
        className="justify-self-start"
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
    return <p>{t("card.gone")}</p>;
  }
  const linked = connection.links.some(
    (link) => link.memberId === overview.selfMemberId,
  );
  if (linked) {
    return <p role="status">{t("card.linked", { name: connection.name })}</p>;
  }
  if (connection.status === "error") {
    return (
      <p role="alert" className="text-danger!">
        {t("card.failed")}
      </p>
    );
  }
  return (
    <LinkStep
      workspaceId={workspaceId}
      connection={connection}
      overview={overview}
    />
  );
}

/** An agent's offer to answer from a messaging app, set up in the chat (D-357). */
export function GatewayCardView(props: Props) {
  const { t } = useTranslation("gateway");
  const { card, workspaceId } = props;
  const overview = useGatewayOverview(workspaceId);
  return (
    <CardPan
      lead={<NetworkBadge network={card.network} />}
      title={t("card.title", {
        network: t(`networks.${card.network}.name`),
        agent: props.agentName,
      })}
      text={card.reason}
    >
      {overview.data === undefined ? null : card.applied ? (
        <Pairing
          connectionId={card.applied}
          workspaceId={workspaceId}
          overview={overview.data}
        />
      ) : (
        <Steps {...props} overview={overview.data} />
      )}
    </CardPan>
  );
}
