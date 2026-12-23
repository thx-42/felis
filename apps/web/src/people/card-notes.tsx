import type { PersonCardDetail } from "@felis/shared";
import { type FormEvent, useState } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "../ui/button.tsx";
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
    <div className="rounded-xl border border-line bg-surface px-3 py-2.5 text-sm leading-relaxed">
      <p className="whitespace-pre-line wrap-anywhere">{note.body}</p>
      <p className="mt-1 text-xs text-ink-3">
        {author} · <time dateTime={note.at}>{date}</time>
      </p>
    </div>
  );
}

/** The Notes tab: signed notes, the add form and what the agent does with them. */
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
    <div className="flex max-w-[720px] flex-col gap-2.5">
      {card.notes.length === 0 ? (
        <p className="t3 text-[13px]">{t("card.notesEmpty")}</p>
      ) : (
        card.notes.map((note) => (
          <NoteCard key={note.id} note={note} lookup={lookup} />
        ))
      )}
      <form onSubmit={submit} className="flex gap-2">
        <input
          className="input min-w-0 flex-1"
          value={body}
          onChange={(event) => setBody(event.target.value)}
          placeholder={placeholder}
          aria-label={placeholder}
          autoComplete="off"
        />
        <Button
          type="submit"
          variant="secondary"
          disabled={body.trim() === "" || add.isPending}
        >
          {t("card.noteAdd")}
        </Button>
      </form>
      {add.isError ? (
        <p role="alert" className="text-sm text-danger">
          {peopleErrorText(add.error, t)}
        </p>
      ) : null}
      <p className="t3 text-[13px] leading-relaxed">
        {t("card.notesFooter", { name: card.name })}
      </p>
    </div>
  );
}
