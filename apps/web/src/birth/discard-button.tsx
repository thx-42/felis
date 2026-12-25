import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { apiVoid } from "../lib/api.ts";

function useDiscard(agentId: string, onDiscarded: () => void) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () =>
      apiVoid(`/api/agents/${encodeURIComponent(agentId)}/birth`),
    onSuccess: async () => {
      // Leave first: what is on screen belongs to an agent that is gone.
      onDiscarded();
      await queryClient.invalidateQueries();
    },
  });
}

/** Gives a birth up, after saying what goes with it. */
export function DiscardButton({
  agentId,
  onDiscarded,
}: {
  agentId: string;
  onDiscarded: () => void;
}) {
  const { t } = useTranslation("birth");
  const [asked, setAsked] = useState(false);
  const discard = useDiscard(agentId, onDiscarded);
  if (!asked) {
    return (
      <button
        type="button"
        className="m-lk2 self-center"
        onClick={() => setAsked(true)}
      >
        {t("discard.ask")}
      </button>
    );
  }
  return (
    <div role="alert" className="m-pan flex flex-col gap-2 text-sm">
      <p>{t("discard.warning")}</p>
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          className="m-bt m-dng"
          disabled={discard.isPending}
          onClick={() => discard.mutate()}
        >
          {t("discard.confirm")}
        </button>
        <button type="button" className="m-bt" onClick={() => setAsked(false)}>
          {t("discard.keep")}
        </button>
      </div>
      {discard.error === null ? null : (
        <p className="m-error">{discard.error.message}</p>
      )}
    </div>
  );
}
