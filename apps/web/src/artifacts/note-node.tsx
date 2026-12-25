import type { Node, NodeProps } from "@xyflow/react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { CloseIcon } from "../ui/close-icon.tsx";

export type NoteData = {
  text: string;
  editable: boolean;
  onText: (id: string, text: string) => void;
  onRemove: (id: string) => void;
};
export type NoteNode = Node<NoteData, "note">;

/** A note a human pins on the canvas, beside the boards (D-126). */
export function NoteView({ id, data }: NodeProps<NoteNode>) {
  const { t } = useTranslation("artifacts");
  const [text, setText] = useState(data.text);
  return (
    <div className="m-note-card relative">
      <textarea
        value={text}
        rows={4}
        maxLength={1000}
        readOnly={!data.editable}
        aria-label={t("editor.note")}
        placeholder={t("editor.notePlaceholder")}
        onChange={(event) => setText(event.target.value)}
        onBlur={() => {
          if (text !== data.text) data.onText(id, text);
        }}
        className="nodrag"
      />
      {data.editable ? (
        <button
          type="button"
          aria-label={t("editor.removeNote")}
          onClick={() => data.onRemove(id)}
          className="m-ig"
        >
          <CloseIcon size={12} />
        </button>
      ) : null}
    </div>
  );
}
