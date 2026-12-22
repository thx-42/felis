import type { DocumentData, DocumentDetail } from "@felis/shared";
import { Link } from "@tanstack/react-router";
import { type FormEvent, useState } from "react";
import { useTranslation } from "react-i18next";
import { ButtonMenu, type MenuEntry } from "../app-views/menu.tsx";
import { CatAvatar } from "../avatar/cat-avatar.tsx";
import { cn } from "../lib/cn.ts";
import { errorText } from "../settings/errors.ts";
import { Button } from "../ui/button.tsx";
import {
  documentFileUrl,
  useAddDocumentNote,
  useRenameDocument,
  useRetryDocument,
} from "./document-queries.ts";
import type { AskDelete } from "./file-actions.tsx";
import { titleOf } from "./file-filters.ts";
import { documentDate } from "./file-format.ts";
import { Highlight } from "./highlight.tsx";
import type { LibraryScope } from "./queries.ts";

function download(href: string, name: string) {
  const link = document.createElement("a");
  link.href = href;
  link.download = name;
  link.click();
}

/** What one does with the file: read it again, rename, download, delete. */
function SheetMenu({
  scope,
  doc,
  onRename,
  onDelete,
}: {
  scope: LibraryScope;
  doc: DocumentDetail;
  onRename: () => void;
  onDelete: AskDelete;
}) {
  const { t } = useTranslation("rooms");
  const retry = useRetryDocument(scope, doc.path);
  const title = titleOf(doc);
  const entries: MenuEntry[] = [
    ...(doc.stage === "done"
      ? [
          {
            label: t("library.files.sheet.readAgain"),
            title: t("library.files.sheet.readAgainHint"),
            disabled: retry.isPending,
            onSelect: () => retry.mutate(),
          },
        ]
      : []),
    { label: t("library.files.sheet.rename"), onSelect: onRename },
    {
      label: t("library.files.trash.download"),
      onSelect: () => download(documentFileUrl(scope, doc.path), doc.name),
    },
    { separator: "delete" },
    {
      label: t("library.files.trash.deleteMenu"),
      danger: true,
      onSelect: () => onDelete({ path: doc.path, title }),
    },
  ];
  return (
    <ButtonMenu
      label={t("library.files.trash.actions", { title })}
      entries={entries}
      className="icon-btn flex-none"
    >
      ⋯
    </ButtonMenu>
  );
}

/** The sheet's readable title, renamed in place; the file keeps its name. */
export function SheetTitle({
  scope,
  doc,
  onDelete,
}: {
  scope: LibraryScope;
  doc: DocumentDetail;
  onDelete: AskDelete;
}) {
  const { t } = useTranslation("rooms");
  const rename = useRenameDocument(scope, doc.path);
  const [draft, setDraft] = useState<string | null>(null);
  const submit = (event: FormEvent) => {
    event.preventDefault();
    const title = draft?.trim() ?? "";
    if (title === "") return;
    rename.mutate(title, { onSuccess: () => setDraft(null) });
  };
  if (draft === null) {
    return (
      <div className="flex items-center gap-2">
        <h1 className="h1 min-w-0 flex-1 wrap-anywhere">{titleOf(doc)}</h1>
        <SheetMenu
          scope={scope}
          doc={doc}
          onRename={() => setDraft(titleOf(doc))}
          onDelete={onDelete}
        />
      </div>
    );
  }
  return (
    <form className="flex flex-wrap items-center gap-2" onSubmit={submit}>
      <input
        className="input h-11 min-w-0 flex-1 text-lg font-semibold"
        aria-label={t("library.files.sheet.rename")}
        value={draft}
        maxLength={120}
        onChange={(event) => setDraft(event.target.value)}
      />
      <Button type="submit" disabled={rename.isPending}>
        {t("library.files.sheet.save")}
      </Button>
      <Button variant="ghost" onClick={() => setDraft(null)}>
        {t("library.files.sheet.cancel")}
      </Button>
      {rename.isError ? (
        <p role="alert" className="w-full text-xs text-danger">
          {errorText(rename.error)}
        </p>
      ) : null}
    </form>
  );
}

/** The two or three figures the agent marked as the ones that count. */
export function KeyFigures({ data }: { data: readonly DocumentData[] }) {
  const figures = data.filter((item) => item.highlight).slice(0, 3);
  if (figures.length === 0) return null;
  return (
    <div className="grid grid-cols-2 gap-2.5 md:grid-cols-3">
      {figures.map((item, index) => (
        <div
          key={`${item.key}:${item.value}`}
          className={cn(
            "flex flex-col gap-1 px-4 py-3.5",
            index === 0 ? "glow max-md:col-span-2" : "card",
          )}
        >
          <span className="num relative text-[22px] leading-tight font-semibold wrap-anywhere">
            {item.value}
          </span>
          <span className="t2 relative text-[13px]">{item.key}</span>
        </div>
      ))}
    </div>
  );
}

function groupsOf(data: readonly DocumentData[], other: string) {
  const groups = new Map<string, DocumentData[]>();
  for (const item of data) {
    const name = item.group ?? other;
    groups.set(name, [...(groups.get(name) ?? []), item]);
  }
  return [...groups];
}

/** Everything the agent read in the file, by theme, each with its place. */
export function ReadFacts({
  doc,
  query,
}: {
  doc: DocumentDetail;
  query: string;
}) {
  const { t } = useTranslation("rooms");
  if (doc.data.length === 0) return null;
  return (
    <section className="flex flex-col gap-2">
      <h2 className="eyebrow">
        {doc.classifiedBy
          ? t("library.files.sheet.readBy", { name: doc.classifiedBy })
          : t("library.files.sheet.read")}
      </h2>
      <div className="card overflow-hidden">
        {groupsOf(doc.data, t("library.files.sheet.other")).map(
          ([name, items], index) => (
            <div key={name} className={cn(index > 0 && "border-t border-line")}>
              <h3 className="t3 px-4 pt-2.5 pb-1 text-xs font-semibold">
                {name}
              </h3>
              {items.map((item) => (
                <div
                  key={`${item.key}:${item.value}:${item.where}`}
                  className="flex items-start justify-between gap-4 px-4 py-2"
                >
                  <span className="t2 min-w-0 flex-1 pt-px text-sm">
                    {item.key}
                  </span>
                  <span className="flex min-w-0 max-w-[60%] flex-col items-end gap-0.5 text-right">
                    <span className="text-[15px] font-medium wrap-anywhere">
                      <Highlight text={item.value} query={query} />
                    </span>
                    {item.where ? (
                      <span className="t3 text-xs wrap-anywhere">
                        {item.where}
                      </span>
                    ) : null}
                  </span>
                </div>
              ))}
              <div className="h-1.5" />
            </div>
          ),
        )}
      </div>
    </section>
  );
}

/** Who the file concerns: each one's part in it and what it is. */
export function SheetParties({
  workspaceId,
  doc,
  onEdit,
}: {
  workspaceId: string;
  doc: DocumentDetail;
  onEdit: () => void;
}) {
  const { t } = useTranslation("rooms");
  return (
    <section className="flex flex-col gap-1.5">
      <div className="flex items-center justify-between">
        <h2 className="eyebrow">{t("library.files.sheet.parties")}</h2>
        <Button variant="ghost" size="sm" onClick={onEdit}>
          {t("library.files.peopleEdit")}
        </Button>
      </div>
      {doc.parties.length === 0 ? (
        <p className="t3 text-sm">{t("library.files.peopleNone")}</p>
      ) : null}
      {doc.parties.map((party) => {
        const body = (
          <>
            <span
              className={cn(
                "av flex-none bg-panel text-xs font-semibold",
                party.kind === "person" ? "rounded-full" : "rounded-[10px]",
              )}
              style={{ width: 34, height: 34 }}
            >
              {party.name.slice(0, 2).toUpperCase()}
            </span>
            <span className="flex min-w-0 flex-1 flex-col gap-0.5">
              <span className="flex flex-wrap items-center gap-1.5 font-medium">
                {party.name}
                {party.role ? <span className="chip">{party.role}</span> : null}
              </span>
              {party.about ? (
                <span className="t2 text-[13.5px]">{party.about}</span>
              ) : null}
            </span>
          </>
        );
        return party.cardId === null ? (
          <div key={party.name} className="row px-2.5 py-2">
            {body}
          </div>
        ) : (
          <Link
            key={party.name}
            to="/w/$workspaceId/people"
            params={{ workspaceId }}
            search={{ card: party.cardId }}
            className="row px-2.5 py-2 no-underline"
          >
            {body}
          </Link>
        );
      })}
    </section>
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
  const { t, i18n } = useTranslation("rooms");
  const [body, setBody] = useState("");
  const add = useAddDocumentNote(scope, doc.path);
  const submit = (event: FormEvent) => {
    event.preventDefault();
    const trimmed = body.trim();
    if (trimmed !== "")
      add.mutate({ body: trimmed }, { onSuccess: () => setBody("") });
  };
  return (
    <section className="flex flex-col gap-3">
      <h2 className="eyebrow">{t("library.files.comments.title")}</h2>
      {doc.notes.map((note) => (
        <div key={`${note.at}:${note.by}`} className="flex gap-2.5">
          {note.agent ? (
            <span
              className="av av-cat flex-none"
              style={{ width: 28, height: 28 }}
            >
              <CatAvatar seed={note.by} kind="agent" size={28} still />
            </span>
          ) : (
            <span
              className="av av-human flex-none text-xs"
              style={{ width: 28, height: 28 }}
            >
              {note.by.slice(0, 1).toUpperCase()}
            </span>
          )}
          <div className="flex min-w-0 flex-1 flex-col gap-0.5">
            <span className="text-[13px]">
              <b>{note.by}</b>{" "}
              <span className="t3">
                · {documentDate(note.at, i18n.language)}
              </span>
            </span>
            <p className="m-0 text-[14.5px] leading-normal whitespace-pre-wrap">
              {note.body}
            </p>
          </div>
        </div>
      ))}
      <form className="flex gap-2" onSubmit={submit}>
        <input
          className="input h-11 min-w-0 flex-1"
          aria-label={t("library.files.comments.label")}
          placeholder={t("library.files.comments.placeholder")}
          value={body}
          onChange={(event) => setBody(event.target.value)}
        />
        <Button
          type="submit"
          variant="secondary"
          className="h-11"
          disabled={add.isPending || body.trim() === ""}
        >
          {t("library.files.comments.send")}
        </Button>
      </form>
      {add.isError ? (
        <p role="alert" className="text-xs text-danger">
          {errorText(add.error)}
        </p>
      ) : null}
      <p className="t3 text-xs">{t("library.files.comments.hint")}</p>
    </section>
  );
}
