import { type Delivery, z } from "@felis/shared";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useContext } from "react";
import { useTranslation } from "react-i18next";
import { api } from "../lib/api.ts";
import { errorText } from "../settings/errors.ts";
import { MessageActionsContext } from "./message-actions.tsx";

const okSchema = z.object({ ok: z.literal(true) });

/** The agent reads the waiting message at its next step, not after its task. */
function SendNow({
  messageId,
  threadId,
}: {
  messageId: string;
  threadId: string;
}) {
  const { t } = useTranslation("chat");
  const queryClient = useQueryClient();
  const now = useMutation({
    mutationFn: () =>
      api(`/api/messages/${encodeURIComponent(messageId)}/now`, okSchema, {
        method: "POST",
        body: {},
      }),
    onSettled: () =>
      queryClient.invalidateQueries({ queryKey: ["thread", threadId] }),
  });
  return (
    <span className="flex flex-col items-end gap-0.5">
      <button
        type="button"
        disabled={now.isPending}
        onClick={() => now.mutate()}
        title={t("pending.sendNowTitle")}
        className="btn btn-sm flex-none not-italic disabled:opacity-50"
      >
        {t("pending.sendNow")}
      </button>
      {now.error ? (
        <span role="alert" className="not-italic text-xs text-danger">
          {errorText(now.error)}
        </span>
      ) : null}
    </span>
  );
}

/** Under a message the working agent has not read yet; its author may hurry it. */
export function PendingNote({
  messageId,
  authorMemberId,
  pending,
}: {
  messageId: string;
  authorMemberId: string;
  pending: Delivery;
}) {
  const { t } = useTranslation("chat");
  const place = useContext(MessageActionsContext);
  const own = place !== undefined && place.selfMemberId === authorMemberId;
  return (
    <div className="flex items-center justify-between gap-2 text-xs italic text-ink-3">
      <span>{t(`pending.${pending}`)}</span>
      {own && pending === "later" ? (
        <SendNow messageId={messageId} threadId={place.threadId} />
      ) : null}
    </div>
  );
}
