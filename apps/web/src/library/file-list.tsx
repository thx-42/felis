import { type DocumentSummary, documentCategory } from "@felis/shared";
import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { cn } from "../lib/cn.ts";
import { errorText } from "../settings/errors.ts";
import { documentMeta } from "./file-format.ts";
import { Highlight } from "./highlight.tsx";

const PAGE_SIZE = 50;
const ALL_CATEGORIES = "__all__";
const UNCATEGORIZED = "";

/** Rare kinds of files stay folded: a big library has more than a hundred. */
const SHOWN_CATEGORIES = 6;

type CategoryEntry = { key: string; label: string; count: number };

function CategoryPills({
  categories,
  total,
  selected,
  onSelect,
}: {
  categories: readonly CategoryEntry[];
  total: number;
  selected: string;
  onSelect: (key: string) => void;
}) {
  const { t } = useTranslation("rooms");
  const [unfolded, setUnfolded] = useState(false);
  if (categories.length <= 1) return null;
  const folds = categories.length > SHOWN_CATEGORIES + 1;
  const shown =
    folds && !unfolded
      ? categories.filter(
          (cat, index) => index < SHOWN_CATEGORIES || cat.key === selected,
        )
      : categories;
  return (
    <div className="flex flex-wrap gap-1">
      <button
        type="button"
        onClick={() => onSelect(ALL_CATEGORIES)}
        aria-pressed={selected === ALL_CATEGORIES}
        className={cn(
          "rounded-sm border px-2 py-0.5 text-xs",
          selected === ALL_CATEGORIES
            ? "border-accent bg-accent/10 text-ink font-medium"
            : "border-line-2 text-ink-2 hover:bg-hover",
        )}
      >
        {t("library.files.allCategories", { count: total })}
      </button>
      {shown.map((cat) => (
        <button
          key={cat.key || "uncategorized"}
          type="button"
          onClick={() => onSelect(cat.key)}
          aria-pressed={selected === cat.key}
          className={cn(
            "rounded-sm border px-2 py-0.5 text-xs",
            selected === cat.key
              ? "border-accent bg-accent/10 text-ink font-medium"
              : "border-line-2 text-ink-2 hover:bg-hover",
          )}
        >
          {cat.label} ({cat.count})
        </button>
      ))}
      {folds ? (
        <button
          type="button"
          aria-expanded={unfolded}
          onClick={() => setUnfolded(!unfolded)}
          className="rounded-sm px-2 py-0.5 text-xs text-ink-3 hover:bg-hover"
        >
          {unfolded
            ? t("library.files.fewerCategories")
            : t("library.files.moreCategories", {
                count: categories.length - shown.length,
              })}
        </button>
      ) : null}
    </div>
  );
}

function FileRow({
  doc,
  query,
  current,
  onOpen,
}: {
  doc: DocumentSummary;
  query: string;
  current: boolean;
  onOpen: (path: string) => void;
}) {
  const { t, i18n } = useTranslation("rooms");
  return (
    <li>
      <button
        type="button"
        onClick={() => onOpen(doc.path)}
        aria-current={current ? "page" : undefined}
        className={cn(
          "flex w-full items-start gap-3 rounded-sm px-2.5 py-2.5 text-left hover:bg-hover",
          current && "bg-hover",
        )}
      >
        <span className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span className="truncate text-sm font-medium">{doc.name}</span>
          <span className="t3 text-xs">{documentMeta(doc, i18n.language)}</span>
          {doc.hit ? (
            <span className="t2 text-xs leading-[1.45]">
              {t("library.files.foundIn", {
                where: t(`library.files.places.${doc.hit.where}`),
              })}{" "}
              <Highlight text={doc.hit.snippet} query={query} />
            </span>
          ) : null}
        </span>
      </button>
    </li>
  );
}

function SearchField({
  query,
  onQuery,
}: {
  query: string;
  onQuery: (value: string) => void;
}) {
  const { t } = useTranslation("rooms");
  return (
    <label className="flex h-[38px] items-center gap-2 rounded-sm border border-line-2 bg-surface px-2.5">
      <span className="t3 flex">
        <svg
          width="15"
          height="15"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.7"
          strokeLinecap="round"
          aria-hidden="true"
        >
          <path d="M11 4.5a6.5 6.5 0 1 0 0 13 6.5 6.5 0 0 0 0-13zM20 20l-4-4" />
        </svg>
      </span>
      <input
        type="search"
        value={query}
        aria-label={t("library.files.searchLabel")}
        placeholder={t("library.files.searchPlaceholder")}
        onChange={(event) => onQuery(event.target.value)}
        className="min-w-0 flex-1 bg-transparent text-sm text-ink outline-none placeholder:text-ink-3"
      />
    </label>
  );
}

function buildCategories(
  documents: readonly DocumentSummary[] | undefined,
  uncategorizedLabel: string,
): CategoryEntry[] {
  if (!documents) return [];
  const counts = new Map<string, number>();
  for (const doc of documents) {
    const key = documentCategory(doc.type);
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  return [...counts.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .map(([key, count]) => ({
      key,
      label: key === UNCATEGORIZED ? uncategorizedLabel : key,
      count,
    }));
}

/** The left column: the files and their search results. */
export function FileList({
  documents,
  error,
  searching,
  query,
  activePath,
  onQuery,
  onOpen,
}: {
  documents: readonly DocumentSummary[] | undefined;
  error: unknown;
  searching: boolean;
  query: string;
  activePath: string | undefined;
  onQuery: (value: string) => void;
  onOpen: (path: string) => void;
}) {
  const { t } = useTranslation(["rooms", "common"]);
  const [selectedCategory, setSelectedCategory] = useState(ALL_CATEGORIES);
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);

  const categories = useMemo(
    () => buildCategories(documents, t("library.files.uncategorized")),
    [documents, t],
  );

  const effectiveCategory =
    searching ||
    selectedCategory === ALL_CATEGORIES ||
    categories.some((c) => c.key === selectedCategory)
      ? selectedCategory
      : ALL_CATEGORIES;

  const filtered = useMemo(() => {
    if (!documents) return undefined;
    if (searching || effectiveCategory === ALL_CATEGORIES) return documents;
    return documents.filter(
      (doc) => documentCategory(doc.type) === effectiveCategory,
    );
  }, [documents, searching, effectiveCategory]);

  const visible = filtered?.slice(0, visibleCount);
  const remaining = filtered ? Math.max(0, filtered.length - visibleCount) : 0;

  return (
    <div className="flex min-h-0 flex-col gap-2.5 border-b border-line p-3 md:border-r md:border-b-0">
      <SearchField query={query} onQuery={onQuery} />
      {!searching && documents && documents.length > 0 ? (
        <CategoryPills
          categories={categories}
          total={documents.length}
          selected={effectiveCategory}
          onSelect={(key) => {
            setSelectedCategory(key);
            setVisibleCount(PAGE_SIZE);
          }}
        />
      ) : null}
      {error ? (
        <p role="alert" className="px-1 text-xs text-danger">
          {errorText(error)}
        </p>
      ) : null}
      {documents === undefined && !error ? (
        <p className="t3 px-1 text-xs">{t("common:loading")}</p>
      ) : null}
      {documents !== undefined && documents.length === 0 && searching ? (
        <p className="t3 px-1 text-xs">
          {t("library.files.noResults", { query: query.trim() })}
        </p>
      ) : null}
      <ul className="flex flex-col gap-0.5">
        {visible?.map((doc) => (
          <FileRow
            key={doc.path}
            doc={doc}
            query={query}
            current={doc.path === activePath}
            onOpen={onOpen}
          />
        ))}
      </ul>
      {remaining > 0 ? (
        <button
          type="button"
          onClick={() => setVisibleCount((count) => count + PAGE_SIZE)}
          className="rounded-sm border border-line-2 px-2.5 py-1.5 text-xs text-ink-2 hover:bg-hover"
        >
          {t("library.files.showMore", { remaining })}
        </button>
      ) : null}
    </div>
  );
}
