import { type FormEvent, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { MemberAvatar } from "../avatar/member-avatar.tsx";
import { Icon } from "../kit/icon.tsx";
import { isComposing } from "../lib/composing.ts";
import { useMe } from "../onboarding/queries.ts";

/** A comment: Enter sends it, Shift + Enter goes to the next line. */
export function CommentForm({
  pending,
  onSend,
}: {
  pending: boolean;
  onSend: (body: string, onSent: () => void) => void;
}) {
  const { t } = useTranslation("rooms");
  const me = useMe().data?.user;
  const [body, setBody] = useState("");
  const form = useRef<HTMLFormElement>(null);
  const submit = (event: FormEvent) => {
    event.preventDefault();
    const next = body.trim();
    if (next && !pending) onSend(next, () => setBody(""));
  };
  return (
    <form ref={form} className="m-askb" onSubmit={submit}>
      {me ? (
        <MemberAvatar
          member={{
            ...me,
            kind: "human",
            appearance: me.appearance ?? undefined,
          }}
          size={30}
        />
      ) : null}
      <textarea
        rows={1}
        maxLength={10000}
        value={body}
        aria-label={t("board.card.comment.label")}
        placeholder={t("board.card.comment.placeholder")}
        onChange={(event) => setBody(event.target.value)}
        onKeyDown={(event) => {
          if (event.key !== "Enter" || event.shiftKey || isComposing(event))
            return;
          event.preventDefault();
          form.current?.requestSubmit();
        }}
      />
      {body.trim() ? (
        <button
          type="submit"
          className="m-send2"
          aria-label={t("board.card.comment.send")}
          disabled={pending}
        >
          <Icon name="up" />
        </button>
      ) : null}
    </form>
  );
}

/** At the end of a card: put it away, or delete it for good, asked twice. */
export function CardEnd({
  archived,
  busy,
  onArchive,
  onDelete,
}: {
  archived: boolean;
  busy: boolean;
  /** None while the card is a goal: it is already off the board. */
  onArchive: (() => void) | undefined;
  onDelete: () => void;
}) {
  const { t } = useTranslation("rooms");
  const [confirming, setConfirming] = useState(false);
  return (
    <div className="m-flx mt-[13px] *:flex-1">
      {onArchive ? (
        <button
          type="button"
          className="m-bt"
          disabled={busy}
          onClick={onArchive}
        >
          {t(archived ? "board.restore" : "board.card.archive")}
        </button>
      ) : null}
      <button
        type="button"
        className="m-bt text-danger"
        disabled={busy}
        onClick={() => (confirming ? onDelete() : setConfirming(true))}
      >
        {t(confirming ? "board.card.confirmDelete" : "board.card.delete")}
      </button>
    </div>
  );
}
