import type { Message } from "@felis/shared";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { isComposing } from "../lib/composing.ts";
import { Button } from "../ui/button.tsx";

/** The message rewritten in place; sending it forks the conversation. */
export function Editor({
  message,
  pending,
  onSend,
  onCancel,
}: {
  message: Message;
  pending: boolean;
  onSend: (bodyMd: string) => void;
  onCancel: () => void;
}) {
  const { t } = useTranslation("chat");
  const [body, setBody] = useState(message.bodyMd);
  return (
    <form
      className="m-medit"
      onSubmit={(event) => {
        event.preventDefault();
        if (body.trim() !== "" && !pending) onSend(body);
      }}
    >
      <textarea
        aria-label={t("messageActions.editLabel")}
        value={body}
        rows={3}
        onChange={(event) => setBody(event.target.value)}
        onKeyDown={(event) => {
          if (isComposing(event)) return;
          if (event.key === "Escape") onCancel();
          if (event.key === "Enter" && !event.shiftKey) {
            event.preventDefault();
            event.currentTarget.form?.requestSubmit();
          }
        }}
        className="textarea min-h-0"
      />
      <p className="text-xs text-ink-3">{t("messageActions.editHint")}</p>
      <div className="flex justify-end gap-2">
        <Button variant="secondary" onClick={onCancel}>
          {t("messageActions.cancel")}
        </Button>
        <Button type="submit" disabled={pending || body.trim() === ""}>
          {t("messageActions.sendInThread")}
        </Button>
      </div>
    </form>
  );
}
