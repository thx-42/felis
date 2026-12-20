import {
  type ApplyIdleReview,
  agentDetailSchema,
  type IdleReviewCard,
} from "@felis/shared";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { ApiError, api } from "../lib/api.ts";
import { Button } from "../ui/button.tsx";

function useApplyIdleReview(agentId: string, onApplied: () => void) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: ApplyIdleReview) =>
      api(
        `/api/agents/${encodeURIComponent(agentId)}/idle-review`,
        agentDetailSchema,
        { body },
      ),
    onSuccess: async () => {
      await queryClient.invalidateQueries();
      onApplied();
    },
  });
}

/** One-click confirmation card to change an agent's idle-review mode. */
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
  const apply = useApplyIdleReview(agentId ?? "", onApplied);

  if (card.applied) {
    return (
      <p role="status" className="t3 mt-1 text-sm">
        {t("chat:idleReviewCard.applied", { mode: modeLabel })}
      </p>
    );
  }
  if (agentId === undefined) return null;

  const errorText = apply.isError
    ? apply.error instanceof ApiError
      ? apply.error.message
      : t("chat:idleReviewCard.failed")
    : undefined;

  return (
    <div className="mt-2 flex flex-col gap-2 rounded-lg border border-line bg-surface p-3 text-sm">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-col gap-0.5">
          <span className="font-semibold">
            {t("chat:idleReviewCard.title", { mode: modeLabel })}
          </span>
          <span className="t3 text-xs">
            {card.reason || t(`agents:idleReview.hints.${card.mode}`)}
          </span>
        </div>
        <Button
          type="button"
          size="sm"
          disabled={apply.isPending}
          onClick={() => apply.mutate({ mode: card.mode, messageId })}
        >
          {apply.isPending
            ? t("chat:idleReviewCard.applying")
            : t("chat:idleReviewCard.apply")}
        </Button>
      </div>
      {errorText ? (
        <p role="alert" className="text-xs text-danger">
          {errorText}
        </p>
      ) : null}
    </div>
  );
}
