import type {
  AgentAppearance,
  Delivery,
  Mentions,
  Message,
} from "@felis/shared";
import { useTranslation } from "react-i18next";
import { Button } from "../ui/button.tsx";
import { CloseIcon } from "../ui/close-icon.tsx";
import { readDelivery } from "./send-prefs.ts";

export type SendOptions = {
  replyToId?: string;
  delivery?: Delivery;
  /** The cat dressed to answer a question about the agent's look. */
  look?: AgentAppearance;
};

export type SendWith = (
  bodyMd: string,
  mentions: Mentions,
  options: SendOptions,
) => Promise<void>;

export type Reply = {
  message: Message;
  /** Who wrote it, as the bar names them. */
  name: string;
};

/** Above the field: the message being answered, and how to give it up. */
function ReplyBar({ name, onCancel }: { name: string; onCancel: () => void }) {
  const { t } = useTranslation("chat");
  return (
    <div className="flex items-center justify-between gap-2 rounded-sm bg-raised px-3 py-1.5 text-xs text-ink-2">
      <span>{t("reply.to", { name })}</span>
      <Button
        type="button"
        variant="ghost"
        size="icon"
        aria-label={t("reply.cancel")}
        title={t("reply.cancelTitle")}
        onClick={onCancel}
      >
        <CloseIcon size={14} />
      </Button>
    </div>
  );
}

/**
 * What goes with a message as it leaves: the message it answers, and when an
 * agent at work reads it (the setting's choice).
 */
export function useSendFlow({
  onSend,
  reply,
  onReply,
}: {
  onSend: SendWith;
  reply: Reply | undefined;
  onReply: (message: Message | undefined) => void;
}) {
  async function send(
    bodyMd: string,
    mentions: Mentions,
    look?: AgentAppearance,
  ): Promise<void> {
    const answering = reply?.message;
    onReply(undefined);
    try {
      await onSend(bodyMd, mentions, {
        ...(answering && { replyToId: answering.id }),
        delivery: readDelivery(),
        ...(look && { look }),
      });
    } catch (failure) {
      // Refused: the draft comes back as it was, reply included.
      if (answering) onReply(answering);
      throw failure;
    }
  }
  const panel =
    reply === undefined ? null : (
      <ReplyBar name={reply.name} onCancel={() => onReply(undefined)} />
    );
  return { send, panel };
}
