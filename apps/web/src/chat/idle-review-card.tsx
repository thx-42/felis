import {
  type ApplyIdleReview,
  agentDetailSchema,
  type DeclineIdleReview,
  type IdleReviewCard,
} from "@felis/shared";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { ApiError, api, apiVoid } from "../lib/api.ts";
import { CardDone, CardPan } from "./card-pan.tsx";

function useCardAction<T>(
  send: (body: T) => Promise<unknown>,
  done: () => void,
) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: send,
    onSuccess: async () => {
      await queryClient.invalidateQueries();
      done();
    },
  });
}

/** Turn it on or not now; never offering it again stays apart. */
function CardActions(props: {
  offer: boolean;
  busy: boolean;
  applying: boolean;
  onApply: () => void;
  onDecline: (forever: boolean) => void;
}) {
  const { t } = useTranslation("chat");
  return (
    <>
      <div className="m-two">
        <button
          type="button"
          className="m-bt"
          disabled={props.busy}
          onClick={() => props.onDecline(false)}
        >
          {t("idleReviewCard.decline")}
        </button>
        <button
          type="button"
          className="m-bt m-go"
          disabled={props.busy}
          onClick={props.onApply}
        >
          {props.applying
            ? t("idleReviewCard.applying")
            : props.offer
              ? t("idleReviewCard.activate")
              : t("idleReviewCard.apply")}
        </button>
      </div>
      {props.offer ? (
        <button
          type="button"
          className="m-skp justify-self-center"
          disabled={props.busy}
          onClick={() => props.onDecline(true)}
        >
          {t("idleReviewCard.stopOffers")}
        </button>
      ) : null}
    </>
  );
}

/** One-click card to change an agent's idle-review mode: apply, not now, or never again. */
export function IdleReviewCardView({
  card,
  agentId,
  messageId,
  onApplied,
}: {
  card: IdleReviewCard;
  agentId: string | undefined;
  messageId: string;
  onApplied: () => void;
}) {
  const { t } = useTranslation(["chat", "agents"]);
  const modeLabel = t(`agents:idleReview.modes.${card.mode}`);
  const path = `/api/agents/${encodeURIComponent(agentId ?? "")}/idle-review`;
  const apply = useCardAction(
    (body: ApplyIdleReview) => api(path, agentDetailSchema, { body }),
    onApplied,
  );
  const decline = useCardAction(
    (body: DeclineIdleReview) =>
      apiVoid(`${path}/decline`, { method: "POST", body }),
    onApplied,
  );

  const settled = card.applied
    ? t("chat:idleReviewCard.applied", { mode: modeLabel })
    : card.declined === "forever"
      ? t("chat:idleReviewCard.declinedForever")
      : card.declined === "once"
        ? t("chat:idleReviewCard.declinedOnce")
        : undefined;
  if (settled) return <CardDone>{settled}</CardDone>;
  if (agentId === undefined) return null;

  const failed = apply.error ?? decline.error;
  const errorText = failed
    ? failed instanceof ApiError
      ? failed.message
      : t("chat:idleReviewCard.failed")
    : undefined;
  const busy = apply.isPending || decline.isPending;

  return (
    <CardPan
      icon="sun"
      title={t("chat:idleReviewCard.title", { mode: modeLabel })}
      text={card.reason || t(`agents:idleReview.hints.${card.mode}`)}
    >
      <CardActions
        offer={card.offer === true}
        busy={busy}
        applying={apply.isPending}
        onApply={() => apply.mutate({ mode: card.mode, messageId })}
        onDecline={(forever) => decline.mutate({ messageId, forever })}
      />
      {errorText ? (
        <p role="alert" className="text-danger!">
          {errorText}
        </p>
      ) : null}
    </CardPan>
  );
}
