import type { DocumentSummary, FollowUp } from "@felis/shared";
import { type ChangeEvent, useRef } from "react";
import { useTranslation } from "react-i18next";
import { cn } from "../lib/cn.ts";
import { errorText } from "../settings/errors.ts";
import { Button } from "../ui/button.tsx";
import { PixLoader } from "../ui/pix-loader.tsx";
import { useAddDocuments } from "./document-queries.ts";
import { titleOf } from "./file-filters.ts";
import { type FilesLayout, filesLayouts } from "./file-layout.ts";
import { Highlight } from "./highlight.tsx";
import type { LibraryScope } from "./queries.ts";

function SearchIcon() {
  return (
    <svg
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      aria-hidden="true"
    >
      <path d="M11 4.5a6.5 6.5 0 1 0 0 13 6.5 6.5 0 0 0 0-13zM20 20l-4-4" />
    </svg>
  );
}

function AddFilesButton({ scope }: { scope: LibraryScope }) {
  const { t } = useTranslation("rooms");
  const input = useRef<HTMLInputElement>(null);
  const add = useAddDocuments(scope);
  const pick = (event: ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(event.target.files ?? []);
    event.target.value = "";
    if (files.length > 0) add.mutate(files);
  };
  return (
    <div className="flex flex-none items-center gap-2">
      {add.isError ? (
        <p role="alert" className="text-xs text-danger">
          {errorText(add.error)}
        </p>
      ) : null}
      <input
        ref={input}
        type="file"
        multiple
        className="hidden"
        aria-label={t("library.files.add")}
        onChange={pick}
      />
      <Button disabled={add.isPending} onClick={() => input.current?.click()}>
        {add.isPending ? t("library.files.adding") : t("library.files.add")}
      </Button>
    </div>
  );
}

/** The top of the Files tab: its title, the add key and the search, over dithering. */
export function FilesBanner({
  scope,
  query,
  onQuery,
}: {
  scope: LibraryScope;
  query: string;
  onQuery: (value: string) => void;
}) {
  const { t } = useTranslation("rooms");
  return (
    <div className="banner flex-none px-4 pt-6 pb-5 md:px-8 md:pt-10">
      <span
        aria-hidden="true"
        className="fade fade-radial o-25 -top-72 -left-24 [--fade:var(--accent)]"
      />
      <span aria-hidden="true" className="fade fade-up" />
      <div className="relative mx-auto flex max-w-[880px] flex-col gap-4">
        <div className="flex items-center gap-3">
          <h2 className="h1 flex-1">{t("library.files.title")}</h2>
          <AddFilesButton scope={scope} />
        </div>
        <label className="relative block">
          <span className="t3 absolute top-1/2 left-3.5 flex -translate-y-1/2">
            <SearchIcon />
          </span>
          <input
            type="search"
            className="input h-12 w-full rounded-xl bg-[rgb(11_11_13/0.6)] pl-11 text-[15px]"
            aria-label={t("library.files.searchLabel")}
            placeholder={t("library.files.searchPlaceholder")}
            value={query}
            onChange={(event) => onQuery(event.target.value)}
          />
        </label>
      </div>
    </div>
  );
}

/** When a search finds a figure or a sentence, the best match comes first. */
export function AnswerCard({
  documents,
  query,
  onOpen,
}: {
  documents: readonly DocumentSummary[];
  query: string;
  onOpen: (path: string) => void;
}) {
  const { t } = useTranslation("rooms");
  const best = documents.find(
    (doc) => doc.hit?.where === "data" || doc.hit?.where === "text",
  );
  if (!best?.hit) return null;
  return (
    <div className="glow flex flex-col gap-2 p-4">
      <span className="eyebrow relative">
        {best.classifiedBy
          ? t("library.files.answer.by", { name: best.classifiedBy })
          : t("library.files.answer.found")}
      </span>
      <p className="relative m-0 text-[17px] leading-snug">
        <Highlight text={best.hit.snippet} query={query} />
      </p>
      <button
        type="button"
        onClick={() => onOpen(best.path)}
        className="t2 relative self-start text-sm underline-offset-2 hover:underline"
      >
        {t("library.files.answer.open", { name: titleOf(best) })}
      </button>
    </div>
  );
}

/** What needs the person, then what is being read now. */
export function AttentionCards({
  questions,
  reading,
  onOpen,
}: {
  questions: readonly FollowUp[];
  reading: readonly DocumentSummary[];
  onOpen: (path: string) => void;
}) {
  const { t } = useTranslation("rooms");
  if (questions.length === 0 && reading.length === 0) return null;
  return (
    <div className="grid gap-3 md:grid-cols-2">
      {questions.map((one) => (
        <button
          key={one.id}
          type="button"
          onClick={() => onOpen(one.document.path)}
          className="card flex flex-col gap-2 border-[rgb(251_191_36/0.35)] p-4 text-left hover:bg-hover"
        >
          <span className="eyebrow flex items-center gap-2">
            <span className="dot warn" />
            {t("library.files.attention.question")}
          </span>
          <span className="text-[15px] leading-snug">
            {one.question ?? one.title}
          </span>
          <span className="t3 text-xs">{one.document.name}</span>
        </button>
      ))}
      {reading.length > 0 ? (
        <div className="card flex flex-col gap-2 p-4">
          <span className="eyebrow flex items-center gap-2">
            <PixLoader />
            {t("library.files.attention.reading", { count: reading.length })}
          </span>
          {reading.slice(0, 3).map((doc) => (
            <button
              key={doc.path}
              type="button"
              onClick={() => onOpen(doc.path)}
              className="shimmer truncate text-left text-sm"
            >
              {titleOf(doc)}
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}

/** List or grid, remembered in this browser. */
export function LayoutSwitch({
  layout,
  onLayout,
}: {
  layout: FilesLayout;
  onLayout: (next: FilesLayout) => void;
}) {
  const { t } = useTranslation("rooms");
  return (
    <fieldset aria-label={t("library.files.layout.label")} className="seg m-0">
      {filesLayouts.map((entry) => (
        <button
          key={entry}
          type="button"
          aria-pressed={entry === layout}
          onClick={() => onLayout(entry)}
          className={cn(entry === layout && "on")}
        >
          {t(`library.files.layout.${entry}`)}
        </button>
      ))}
    </fieldset>
  );
}
