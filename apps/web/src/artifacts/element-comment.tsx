import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useAddComment } from "./design-queries.ts";
import type { DesignEditor } from "./use-design-editor.ts";

/** What the human says about the element, or every element of its style. */
export function ElementComment({
  artifactId,
  boardTitle,
  editor,
  count,
}: {
  artifactId: string;
  boardTitle: string;
  editor: DesignEditor;
  count: number;
}) {
  const { t } = useTranslation("artifacts");
  const add = useAddComment(artifactId);
  const [text, setText] = useState("");
  const picked = editor.picked;
  if (!picked) return null;
  const grouped = picked.group !== null && count > 1;
  const scope = grouped ? editor.scope : "one";
  return (
    <form
      className="m-comment"
      onSubmit={(event) => {
        event.preventDefault();
        add.mutate(
          {
            board: picked.board,
            boardTitle,
            element: { id: picked.id, scope },
            text: text.trim(),
          },
          { onSuccess: () => setText((now) => (now === text ? "" : now)) },
        );
      }}
    >
      <small className="m-hint2" style={{ textAlign: "left" }}>
        {t("editor.commentFor")}
      </small>
      <textarea
        rows={2}
        value={text}
        maxLength={2000}
        aria-label={t("editor.commentFor")}
        onChange={(event) => setText(event.target.value)}
        className="m-fld"
      />
      {grouped ? (
        <fieldset className="m-0 min-w-0 border-0 p-0 grid gap-[5px] text-xs">
          <legend className="sr-only">{t("editor.scope")}</legend>
          {(["all", "one"] as const).map((each) => (
            <label key={each} className="flex items-center gap-2">
              <input
                type="radio"
                name="scope"
                checked={editor.scope === each}
                onChange={() => editor.setScope(each)}
              />
              {t(`editor.${each}`, { count })}
            </label>
          ))}
        </fieldset>
      ) : null}
      {add.isSuccess ? (
        <small className="text-xs" style={{ color: "var(--ok)" }}>
          {t("design.sentTo")}
        </small>
      ) : null}
      {add.error ? (
        <small role="alert" className="m-err-text">
          {add.error.message}
        </small>
      ) : null}
      <button
        type="submit"
        className="m-bt m-sm m-go"
        disabled={add.isPending || text.trim() === ""}
      >
        {t("design.send")}
      </button>
    </form>
  );
}
