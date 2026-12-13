import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "../ui/button.tsx";

function CommentForm({
  pending,
  onSend,
}: {
  pending: boolean;
  onSend: (body: string, onSent: () => void) => void;
}) {
  const { t } = useTranslation("rooms");
  const [body, setBody] = useState("");
  const send = () => {
    const next = body.trim();
    if (next.length === 0 || pending) return;
    onSend(next, () => setBody(""));
  };
  return (
    <div className="flex flex-col gap-2">
      <textarea
        rows={2}
        maxLength={10000}
        value={body}
        aria-label={t("board.card.comment.label")}
        placeholder={t("board.card.comment.placeholder")}
        onChange={(event) => setBody(event.target.value)}
        onKeyDown={(event) => {
          if (event.key !== "Enter" || !(event.metaKey || event.ctrlKey)) {
            return;
          }
          event.preventDefault();
          send();
        }}
        className="textarea min-h-11 resize-none"
      />
      <div className="flex items-center gap-2">
        <span className="t3 text-xs">{t("board.card.comment.hint")}</span>
        <Button
          className="ml-auto"
          disabled={pending || body.trim().length === 0}
          onClick={send}
        >
          {t("board.card.comment.send")}
        </Button>
      </div>
    </div>
  );
}

function PanelActions({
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
    <div className="flex flex-wrap items-center gap-2">
      {onArchive ? (
        <Button
          variant="secondary"
          size="sm"
          disabled={busy}
          onClick={onArchive}
        >
          {t(archived ? "board.restore" : "board.card.archive")}
        </Button>
      ) : null}
      <Button
        variant={confirming ? "danger" : "ghost"}
        size="sm"
        className={confirming ? "" : "text-danger"}
        disabled={busy}
        onClick={() => {
          if (confirming) onDelete();
          else setConfirming(true);
        }}
      >
        {t(confirming ? "board.card.confirmDelete" : "board.card.delete")}
      </Button>
    </div>
  );
}

/** The fixed foot of the card panel: write a comment, archive or delete. */
export function CardPanelFooter({
  archived,
  pending,
  onSend,
  onArchive,
  onDelete,
}: {
  archived: boolean;
  pending: boolean;
  onSend: (body: string, onSent: () => void) => void;
  onArchive: (() => void) | undefined;
  onDelete: () => void;
}) {
  return (
    <footer className="border-t border-line px-6 pb-5 pt-3.5">
      <CommentForm pending={pending} onSend={onSend} />
      <div className="mt-2">
        <PanelActions
          archived={archived}
          busy={pending}
          onArchive={onArchive}
          onDelete={onDelete}
        />
      </div>
    </footer>
  );
}
