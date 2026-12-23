import type { DocumentDetail } from "@felis/shared";
import type { TFunction } from "i18next";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { FollowUpCard } from "../dms/follow-up-card.tsx";
import { useFollowUps } from "../dms/follow-up-queries.ts";
import { cn } from "../lib/cn.ts";
import { useMe } from "../onboarding/queries.ts";
import { errorText } from "../settings/errors.ts";
import { Button } from "../ui/button.tsx";
import { DocumentPeopleDialog } from "./document-people-dialog.tsx";
import { useDocument, useRetryDocument } from "./document-queries.ts";
import { documentDate } from "./file-format.ts";
import { FilePreview, isReadable } from "./file-preview.tsx";
import { ReadingSteps } from "./file-progress.tsx";
import {
  KeyFigures,
  ReadFacts,
  SheetComments,
  SheetParties,
  SheetTitle,
} from "./file-sheet-parts.tsx";
import { Highlight } from "./highlight.tsx";
import { LinksView } from "./links-view.tsx";

const readKeys = {
  "pdf-text": "library.files.sheet.method.pdfText",
  ocr: "library.files.sheet.method.ocr",
  docx: "library.files.sheet.method.docx",
  spreadsheet: "library.files.sheet.method.spreadsheet",
  email: "library.files.sheet.method.email",
  html: "library.files.sheet.method.html",
  odt: "library.files.sheet.method.odt",
  pptx: "library.files.sheet.method.pptx",
  plain: "library.files.sheet.method.plain",
} as const;

function TaskIcon() {
  return (
    <svg
      width="17"
      height="17"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M9 11l3 3 8-8" />
      <path d="M20 12v7a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h9" />
    </svg>
  );
}

/** What comes next: what the agent proposes, or what was decided. */
function NextStep({
  workspaceId,
  doc,
}: {
  workspaceId: string;
  doc: DocumentDetail;
}) {
  const { t, i18n } = useTranslation("rooms");
  const followUps = useFollowUps(workspaceId);
  const next = doc.next;
  if (next === null || next.state === "dismissed") return null;
  if (next.state === "proposed") {
    const open = followUps.data?.find((one) => one.id === next.followUpId);
    return open ? (
      <FollowUpCard workspaceId={workspaceId} followUp={open} />
    ) : null;
  }
  return (
    <div className="card flex items-center gap-3 p-4">
      <span className="flex size-9 flex-none items-center justify-center rounded-[10px] bg-accent-soft text-accent">
        <TaskIcon />
      </span>
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="text-[15px] font-medium">{next.title}</span>
        <span className="t3 text-[13px]">
          {next.due
            ? t("library.files.sheet.due", {
                date: documentDate(next.due, i18n.language),
              })
            : null}
        </span>
      </span>
    </div>
  );
}

/** Reads a read file again: what the agent noted is written anew. */
function ReadAgain({ scope, doc }: { scope: string; doc: DocumentDetail }) {
  const { t } = useTranslation("rooms");
  const retry = useRetryDocument(scope, doc.path);
  return (
    <>
      <Button
        variant="ghost"
        size="sm"
        disabled={retry.isPending}
        onClick={() => retry.mutate()}
        title={t("library.files.sheet.readAgainHint")}
      >
        {t("library.files.sheet.readAgain")}
      </Button>
      {retry.error ? (
        <span
          role="alert"
          className="block max-w-44 text-right text-xs text-danger"
        >
          {errorText(retry.error)}
        </span>
      ) : null}
    </>
  );
}

function About({ doc, onText }: { doc: DocumentDetail; onText: () => void }) {
  const { t } = useTranslation("rooms");
  const rows: [string, string | null][] = [
    [t("library.files.sheet.about.file"), doc.name],
    [
      t("library.files.sheet.about.pages"),
      doc.pages > 0 ? String(doc.pages) : null,
    ],
    [t("library.files.sheet.about.addedBy"), doc.addedBy],
    [t("library.files.sheet.about.readBy"), doc.classifiedBy],
    [
      t("library.files.sheet.about.method"),
      doc.read ? t(readKeys[doc.read]) : null,
    ],
  ];
  return (
    <section className="flex flex-col gap-2">
      <h2 className="eyebrow">{t("library.files.sheet.about.title")}</h2>
      <div className="card px-3.5 py-1">
        {rows
          .filter((row): row is [string, string] => row[1] !== null)
          .map(([label, value], index) => (
            <div
              key={label}
              className={`flex justify-between gap-3 py-2 text-[13px] ${index > 0 ? "border-t border-line" : ""}`}
            >
              <span className="t3">{label}</span>
              <span className="t2 min-w-0 text-right wrap-anywhere">
                {value}
              </span>
            </div>
          ))}
      </div>
      <div className="flex flex-wrap gap-2">
        {doc.text === null ? null : (
          <Button variant="ghost" size="sm" onClick={onText}>
            {t("library.files.sheet.showText")}
          </Button>
        )}
      </div>
    </section>
  );
}

const sheetTabs = [
  "summary",
  "read",
  "people",
  "links",
  "comments",
  "file",
] as const;
type SheetTab = (typeof sheetTabs)[number];

function tabLabel(tab: SheetTab, doc: DocumentDetail, t: TFunction<"rooms">) {
  if (tab === "people")
    return t("library.files.sheet.tabs.people", { count: doc.parties.length });
  if (tab === "comments")
    return t("library.files.sheet.tabs.comments", { count: doc.notes.length });
  return t(`library.files.sheet.tabs.${tab}`);
}

function SheetTabs({
  doc,
  tab,
  onTab,
}: {
  doc: DocumentDetail;
  tab: SheetTab;
  onTab: (next: SheetTab) => void;
}) {
  const { t } = useTranslation("rooms");
  return (
    <div
      role="tablist"
      aria-label={t("library.files.sheet.tabs.label")}
      className="seg max-w-full self-start overflow-x-auto"
    >
      {sheetTabs.map((entry) => (
        <button
          key={entry}
          type="button"
          role="tab"
          aria-selected={entry === tab}
          onClick={() => onTab(entry)}
          className={cn("whitespace-nowrap", entry === tab && "on")}
        >
          {tabLabel(entry, doc, t)}
        </button>
      ))}
    </div>
  );
}

function FileTab({
  scope,
  doc,
  query,
}: {
  scope: string;
  doc: DocumentDetail;
  query: string;
}) {
  const [showText, setShowText] = useState(false);
  return (
    <div className="flex flex-col gap-5">
      {isReadable(doc.status) ? (
        <div className="card overflow-hidden">
          <FilePreview scope={scope} doc={doc} query={query} />
        </div>
      ) : null}
      <About doc={doc} onText={() => setShowText((shown) => !shown)} />
      {showText && doc.text !== null ? (
        <div className="mono max-h-[60vh] overflow-y-auto rounded-md border border-line bg-surface p-3 text-[12.5px] leading-[1.6] text-ink-2 whitespace-pre-wrap">
          <Highlight text={doc.text} query={query} />
        </div>
      ) : null}
    </div>
  );
}

function SheetBody({
  workspaceId,
  doc,
  query,
}: {
  workspaceId: string;
  doc: DocumentDetail;
  query: string;
}) {
  const { i18n } = useTranslation("rooms");
  const [editing, setEditing] = useState(false);
  const [tab, setTab] = useState<SheetTab>("summary");
  const scope = workspaceId;
  const line = [doc.parties[0]?.name, documentDate(doc.date, i18n.language)]
    .filter(Boolean)
    .join(" · ");
  return (
    <div className="relative mx-auto flex w-full max-w-[880px] flex-col gap-5 px-4 pt-2 pb-12 md:px-8">
      <div className="flex flex-col gap-2">
        <SheetTitle scope={scope} doc={doc} />
        <div className="t2 flex flex-wrap items-center gap-2 text-sm">
          {doc.type ? <span className="chip">{doc.type}</span> : null}
          {line}
          {doc.stage === "done" ? (
            <span className="ml-auto">
              <ReadAgain scope={scope} doc={doc} />
            </span>
          ) : null}
        </div>
      </div>
      {doc.stage !== "done" ? <ReadingSteps scope={scope} doc={doc} /> : null}
      <SheetTabs doc={doc} tab={tab} onTab={setTab} />
      <div role="tabpanel" className="flex flex-col gap-6">
        {tab === "summary" ? (
          <>
            {doc.summary ? (
              <p className="m-0 text-[17px] leading-relaxed text-ink">
                <Highlight text={doc.summary} query={query} />
              </p>
            ) : null}
            <NextStep workspaceId={workspaceId} doc={doc} />
            <KeyFigures data={doc.data} />
          </>
        ) : null}
        {tab === "read" ? <ReadFacts doc={doc} query={query} /> : null}
        {tab === "people" ? (
          <SheetParties
            workspaceId={workspaceId}
            doc={doc}
            onEdit={() => setEditing(true)}
          />
        ) : null}
        {tab === "links" ? (
          <div className="relative flex h-[60vh] min-h-[360px] flex-col overflow-hidden rounded-lg border border-line">
            <LinksView workspaceId={workspaceId} path={doc.path} />
          </div>
        ) : null}
        {tab === "comments" ? <SheetComments scope={scope} doc={doc} /> : null}
        {tab === "file" ? (
          <FileTab scope={scope} doc={doc} query={query} />
        ) : null}
      </div>
      {editing ? (
        <DocumentPeopleDialog
          workspaceId={workspaceId}
          scope={scope}
          doc={doc}
          onClose={() => setEditing(false)}
        />
      ) : null}
    </div>
  );
}

/** One file's sheet: what it is, what comes next, what was read, who, comments. */
export function FileSheet({
  workspaceId,
  path,
  query,
  onBack,
}: {
  workspaceId: string;
  path: string;
  query: string;
  onBack: () => void;
}) {
  const { t } = useTranslation(["rooms", "common"]);
  const detail = useDocument(workspaceId, path);
  const color =
    useMe().data?.workspaces.find((one) => one.id === workspaceId)?.color ??
    "var(--accent)";
  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-y-auto">
      <div
        className="relative h-16 flex-none"
        style={{
          background: `linear-gradient(180deg, color-mix(in srgb, ${color} 32%, transparent), transparent)`,
        }}
      >
        <Button
          variant="ghost"
          size="sm"
          className="absolute top-3 left-3"
          onClick={onBack}
        >
          ← {t("library.files.title")}
        </Button>
      </div>
      {detail.data ? (
        <SheetBody workspaceId={workspaceId} doc={detail.data} query={query} />
      ) : (
        <p
          role={detail.isError ? "alert" : undefined}
          className={
            detail.isError ? "p-8 text-sm text-danger" : "t2 p-8 text-sm"
          }
        >
          {detail.isError ? errorText(detail.error) : t("common:loading")}
        </p>
      )}
    </div>
  );
}
