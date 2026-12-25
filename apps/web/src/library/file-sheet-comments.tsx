import type { DocumentDetail } from "@felis/shared";
import { type FormEvent, useState } from "react";
import { useTranslation } from "react-i18next";
import { errorText } from "../settings/errors.ts";
import { Face } from "../shell/faces.tsx";
import { Button } from "../ui/button.tsx";
import { useAddDocumentNote } from "./document-queries.ts";
import { documentDate } from "./file-format.ts";
import type { LibraryScope } from "./queries.ts";

function Comment({ note }: { note: DocumentDetail["notes"][number] }) {
  const { i18n } = useTranslation();
  return (
    <div className="m-flx items-start! pb-[13px]">
      <Face
        size={28}
        human={!note.agent}
        who={{ handle: note.by, name: note.by }}
      />
      <span className="m-gr min-w-0">
        <small className="block text-[13px] text-ink-3">
          {note.by}, {documentDate(note.at, i18n.language)}
        </small>
        <span className="wrap-anywhere whitespace-pre-wrap">{note.body}</span>
      </span>
    </div>
  );
}

/** Comments by people and agents; an agent reads them when it finds the file. */
export function SheetComments({
  scope,
  doc,
}: {
  scope: LibraryScope;
  doc: DocumentDetail;
}) {
  const { t } = useTranslation("rooms");
  const [body, setBody] = useState("");
  const add = useAddDocumentNote(scope, doc.path);
  const submit = (event: FormEvent) => {
    event.preventDefault();
    const trimmed = body.trim();
    if (trimmed === "") return;
    add.mutate(
      { body: trimmed },
      { onSuccess: () => setBody((now) => (now === body ? "" : now)) },
    );
  };
  return (
    <div className="m-pan">
      {doc.notes.map((note) => (
        <Comment key={`${note.at}:${note.by}`} note={note} />
      ))}
      <form className="m-flx" onSubmit={submit}>
        <input
          className="input m-gr"
          aria-label={t("library.files.comments.label")}
          placeholder={t("library.files.comments.placeholder")}
          value={body}
          onChange={(event) => setBody(event.target.value)}
        />
        <Button
          type="submit"
          variant="accent"
          disabled={add.isPending || body.trim() === ""}
        >
          {t("library.files.comments.send")}
        </Button>
      </form>
      {add.isError ? (
        <p role="alert" className="text-danger!">
          {errorText(add.error)}
        </p>
      ) : null}
      <p className="mt-[8px] text-sm!">{t("library.files.comments.hint")}</p>
    </div>
  );
}
