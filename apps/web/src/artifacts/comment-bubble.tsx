import { useState } from "react";
import { useTranslation } from "react-i18next";
import type { Pin } from "./board-node.tsx";
import { useAddComment } from "./design-queries.ts";

/** What the human says about a point of a board, sent to the agent. */
export function CommentBubble({
  artifactId,
  pin,
  boardTitle,
  onDone,
}: {
  artifactId: string;
  pin: Pin;
  boardTitle: string;
  onDone: () => void;
}) {
  const { t } = useTranslation("artifacts");
  const add = useAddComment(artifactId);
  const [text, setText] = useState("");
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        if (text.trim() === "") return;
        add.mutate(
          { ...pin, boardTitle, text: text.trim() },
          { onSuccess: onDone },
        );
      }}
      className="m-bul m-askbul"
      style={{ top: 12, left: 12 }}
    >
      <b>
        {pin.x === undefined
          ? t("editor.onBoard", { board: boardTitle })
          : t("design.on", { board: boardTitle })}
      </b>
      <textarea
        // biome-ignore lint/a11y/noAutofocus: the bubble opens on the human's click, to be written in.
        autoFocus
        rows={3}
        value={text}
        maxLength={2000}
        aria-label={t("design.comment")}
        onChange={(event) => setText(event.target.value)}
        className="m-fld"
        style={{
          height: "auto",
          minHeight: 76,
          padding: "9px 10px",
          resize: "none",
        }}
      />
      <small className="m-hint2" style={{ textAlign: "left" }}>
        {t("design.sentTo")}
      </small>
      {add.error ? (
        <small role="alert" className="m-err-text">
          {add.error.message}
        </small>
      ) : null}
      <div className="m-two">
        <button type="button" className="m-bt m-sm" onClick={onDone}>
          {t("design.cancel")}
        </button>
        <button
          type="submit"
          className="m-bt m-sm m-go"
          disabled={add.isPending || text.trim() === ""}
        >
          {t("design.send")}
        </button>
      </div>
    </form>
  );
}
