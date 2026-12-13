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
    <div className="group relative w-52 rounded-md border border-line bg-raised p-2 text-sm text-ink shadow-soft">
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
        className="nodrag w-full resize-none bg-transparent outline-none placeholder:text-ink-3"
      />
      {data.editable ? (
        <button
          type="button"
          aria-label={t("editor.removeNote")}
          onClick={() => data.onRemove(id)}
          className="icon-btn absolute top-1 right-1 hidden size-6 text-xs group-hover:flex"
        >
          <CloseIcon size={12} />
        </button>
      ) : null}
    </div>
  );
}
