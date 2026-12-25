import type { PersonCardDetail } from "@felis/shared";
import { type FormEvent, useState } from "react";
import { useTranslation } from "react-i18next";
import { peopleErrorText } from "./people-errors.ts";
import type { PeopleLookup } from "./people-lookup.ts";
import { useAddNote } from "./people-queries.ts";

function NoteCard({
  note,
  lookup,
}: {
  note: PersonCardDetail["notes"][number];
  lookup: PeopleLookup;
}) {
  const { t, i18n } = useTranslation("people");
  const author = lookup.nameOf(note.authorMemberId) ?? t("card.noteSomeone");
  const date = new Date(note.at).toLocaleString(i18n.language, {
    dateStyle: "medium",
    timeStyle: "short",
  });
  return (
    <div className="m-pan text-sm leading-relaxed">
      <p className="whitespace-pre-line wrap-anywhere">{note.body}</p>
      <p className="m-note mt-[5px]">
        {author}, <time dateTime={note.at}>{date}</time>
      </p>
    </div>
  );
}

/** The Notes of a card: signed notes, the add form and what the agent does with them. */
export function CardNotes({
  workspaceId,
  card,
  lookup,
}: {
  workspaceId: string;
  card: PersonCardDetail;
  lookup: PeopleLookup;
}) {
  const { t } = useTranslation("people");
  const add = useAddNote(workspaceId, card.id);
  const [body, setBody] = useState("");
  const placeholder = t("card.notePlaceholder", { name: card.name });
  const submit = (event: FormEvent) => {
    event.preventDefault();
    const trimmed = body.trim();
    if (trimmed === "" || add.isPending) return;
    add.mutate(
      { body: trimmed },
      { onSuccess: () => setBody((now) => (now === body ? "" : now)) },
    );
  };
  return (
    <>
      <h3 className="m-sub">{t("card.tabs.notes")}</h3>
      {card.notes.map((note) => (
        <NoteCard key={note.id} note={note} lookup={lookup} />
      ))}
      <form onSubmit={submit} className="m-box flex items-center gap-2 py-2">
        <input
          className="m-gin"
          value={body}
          onChange={(event) => setBody(event.target.value)}
          placeholder={placeholder}
          aria-label={placeholder}
          autoComplete="off"
        />
        <button
          type="submit"
          className="m-bt m-go m-sm"
          disabled={body.trim() === "" || add.isPending}
        >
          {t("card.noteAdd")}
        </button>
      </form>
      {add.isError ? (
        <p role="alert" className="m-err">
          {peopleErrorText(add.error, t)}
        </p>
      ) : null}
      <p className="m-note">{t("card.notesFooter", { name: card.name })}</p>
    </>
  );
}
