import type { DocumentDetail } from "@felis/shared";
import type { TFunction } from "i18next";
import { type FormEvent, useState } from "react";
import { useTranslation } from "react-i18next";
import { cn } from "../lib/cn.ts";
import { errorText } from "../settings/errors.ts";
import { Button } from "../ui/button.tsx";
import { DocumentPeople } from "./document-people.tsx";
import { useAddDocumentNote } from "./document-queries.ts";
import { documentDate, documentMeta } from "./file-format.ts";
import { ReadingSteps } from "./file-progress.tsx";
import { Highlight } from "./highlight.tsx";
import type { LibraryScope } from "./queries.ts";

const readKeys = {
  ocr: "library.files.read.ocr",
  docx: "library.files.read.docx",
  plain: "library.files.read.plain",
} as const;

function ReadMethod({ doc }: { doc: DocumentDetail }) {
  const { t } = useTranslation("rooms");
  if (doc.status !== "read" || doc.read === null) return null;
  const label =
    doc.read === "pdf-text"
      ? t("library.files.read.pdfText", { count: doc.pages })
      : t(readKeys[doc.read]);
  return <p className="t3 text-xs">{label}</p>;
}

function SummaryTab({ doc, query }: { doc: DocumentDetail; query: string }) {
  const { t } = useTranslation("rooms");
  if (doc.status !== "read") return null;
  return (
    <>
      {doc.summary ? (
        <p className="t2 text-sm leading-relaxed">
          <Highlight text={doc.summary} query={query} />
        </p>
      ) : null}
      {doc.data.length > 0 ? (
        <section className="flex flex-col gap-2">
          <h3 className="eyebrow">{t("library.files.relevant")}</h3>
          <div className="overflow-hidden rounded-md border border-line">
            {doc.data.map((item, index) => (
              <div
                key={`${item.key}:${item.where}:${item.value}`}
                className={cn(
                  "flex items-baseline gap-2.5 px-3 py-[9px] text-sm",
                  index > 0 && "border-t border-line",
                )}
              >
                <span className="t3 w-[110px] flex-none text-[13px]">
                  {item.key}
                </span>
                <span className="flex-1">
                  <Highlight text={item.value} query={query} />
                </span>
                <span className="t3 text-[11px]">{item.where}</span>
              </div>
            ))}
          </div>
        </section>
      ) : null}
    </>
  );
}

function NoteForm({ scope, path }: { scope: LibraryScope; path: string }) {
  const { t } = useTranslation("rooms");
  const [body, setBody] = useState("");
  const add = useAddDocumentNote(scope, path);
  const submit = (event: FormEvent) => {
    event.preventDefault();
    const trimmed = body.trim();
    if (trimmed === "") return;
    add.mutate({ body: trimmed }, { onSuccess: () => setBody("") });
  };
  return (
    <>
      <form className="flex gap-2" onSubmit={submit}>
        <input
          className="input min-w-0 flex-1 text-sm"
          aria-label={t("library.files.addNoteLabel")}
          placeholder={t("library.files.addNotePlaceholder")}
          value={body}
          onChange={(event) => setBody(event.target.value)}
        />
        <Button
          type="submit"
          variant="secondary"
          disabled={add.isPending || body.trim() === ""}
        >
          {t("library.files.addNoteSubmit")}
        </Button>
      </form>
      {add.isError ? (
        <p role="alert" className="text-xs text-danger">
          {errorText(add.error)}
        </p>
      ) : null}
    </>
  );
}

function NotesTab({
  scope,
  doc,
  query,
}: {
  scope: LibraryScope;
  doc: DocumentDetail;
  query: string;
}) {
  const { t, i18n } = useTranslation("rooms");
  return (
    <div className="flex flex-col gap-3">
      {doc.notes.map((note) => (
        <div
          key={`${note.at}:${note.by}:${note.body}`}
          className="rounded-md border border-line bg-surface px-3 py-2.5 text-sm leading-normal"
        >
          <p className="whitespace-pre-wrap">
            <Highlight text={note.body} query={query} />
          </p>
          <p className="t3 mt-1 text-xs">
            {note.by} · {documentDate(note.at, i18n.language)}
          </p>
        </div>
      ))}
      <NoteForm scope={scope} path={doc.path} />
      <p className="t3 text-xs leading-relaxed">
        {t("library.files.notesHint")}
      </p>
    </div>
  );
}

function TextTab({ doc, query }: { doc: DocumentDetail; query: string }) {
  if (doc.status !== "read") return null;
  return (
    <div className="flex flex-col gap-2">
      <ReadMethod doc={doc} />
      {doc.text !== null ? (
        <div className="mono rounded-md border border-line bg-surface p-3 text-[12.5px] leading-[1.6] text-ink-2 whitespace-pre-wrap">
          <Highlight text={doc.text} query={query} />
        </div>
      ) : null}
    </div>
  );
}

type InfoTab = "summary" | "notes" | "text";
const infoTabs: readonly InfoTab[] = ["summary", "notes", "text"];

function tabLabel(
  tab: InfoTab,
  noteCount: number,
  t: TFunction<"rooms">,
): string {
  if (tab === "summary") return t("library.files.tabs.summary");
  if (tab === "notes")
    return t("library.files.tabs.notes", { count: noteCount });
  return t("library.files.tabs.text");
}

/** The right column: the file's identity and its three tabs. */
export function FileInfo({
  scope,
  doc,
  query,
}: {
  scope: LibraryScope;
  doc: DocumentDetail;
  query: string;
}) {
  const { t, i18n } = useTranslation("rooms");
  const [tab, setTab] = useState<InfoTab>("summary");
  return (
    <aside className="flex min-h-0 flex-col gap-4 border-line p-5 md:border-l">
      <div>
        <h2 className="text-lg leading-tight font-semibold">{doc.name}</h2>
        <p className="t3 mt-1 text-xs">{documentMeta(doc, i18n.language)}</p>
      </div>
      {doc.stage === "textOnly" || doc.stage === "failed" ? (
        <ReadingSteps scope={scope} doc={doc} />
      ) : null}
      <div
        role="tablist"
        aria-label={t("library.files.tabsLabel")}
        className="seg"
      >
        {infoTabs.map((entry) => (
          <button
            key={entry}
            type="button"
            role="tab"
            aria-selected={entry === tab}
            onClick={() => setTab(entry)}
            className={cn(entry === tab && "on")}
          >
            {tabLabel(entry, doc.notes.length, t)}
          </button>
        ))}
      </div>
      <div className="flex flex-col gap-3">
        {tab === "summary" ? (
          <>
            <SummaryTab doc={doc} query={query} />
            <DocumentPeople scope={scope} doc={doc} />
          </>
        ) : tab === "notes" ? (
          <NotesTab scope={scope} doc={doc} query={query} />
        ) : (
          <TextTab doc={doc} query={query} />
        )}
      </div>
    </aside>
  );
}
