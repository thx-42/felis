import {
  type ApplyIdleReview,
  agentDetailSchema,
  type DeclineIdleReview,
  type IdleReviewCard,
} from "@felis/shared";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { ApiError, api, apiVoid } from "../lib/api.ts";
import { Button } from "../ui/button.tsx";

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

/** Turn on and No on the left; Don't offer again alone on the right. */
function CardActions(props: {
  offer: boolean;
  busy: boolean;
  applying: boolean;
  onApply: () => void;
  onDecline: (forever: boolean) => void;
}) {
  const { t } = useTranslation("chat");
  return (
    <div className="flex flex-wrap items-center gap-2">
      <Button
        type="button"
        size="sm"
        disabled={props.busy}
        onClick={props.onApply}
      >
        {props.applying
          ? t("idleReviewCard.applying")
          : props.offer
            ? t("idleReviewCard.activate")
            : t("idleReviewCard.apply")}
      </Button>
      <Button
        type="button"
        size="sm"
        variant="secondary"
        disabled={props.busy}
        onClick={() => props.onDecline(false)}
      >
        {t("idleReviewCard.decline")}
      </Button>
      {props.offer ? (
        <Button
          type="button"
          size="sm"
          variant="ghost"
          className="ml-auto"
          disabled={props.busy}
          onClick={() => props.onDecline(true)}
        >
          {t("idleReviewCard.stopOffers")}
        </Button>
      ) : null}
    </div>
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
  if (settled) {
    return (
      <p role="status" className="t3 mt-1 text-sm">
        {settled}
      </p>
    );
  }
  if (agentId === undefined) return null;

  const failed = apply.error ?? decline.error;
  const errorText = failed
    ? failed instanceof ApiError
      ? failed.message
      : t("chat:idleReviewCard.failed")
    : undefined;
  const busy = apply.isPending || decline.isPending;

  return (
    <div className="mt-2 flex flex-col gap-2 rounded-lg border border-line bg-surface p-3 text-sm">
      <div className="flex flex-col gap-0.5">
        <span className="font-semibold">
          {t("chat:idleReviewCard.title", { mode: modeLabel })}
        </span>
        <span className="t3 text-xs">
          {card.reason || t(`agents:idleReview.hints.${card.mode}`)}
        </span>
      </div>
      <CardActions
        offer={card.offer === true}
        busy={busy}
        applying={apply.isPending}
        onApply={() => apply.mutate({ mode: card.mode, messageId })}
        onDecline={(forever) => decline.mutate({ messageId, forever })}
      />
      {errorText ? (
        <p role="alert" className="text-xs text-danger">
          {errorText}
        </p>
      ) : null}
    </div>
  );
}
