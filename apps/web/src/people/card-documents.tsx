import type { PersonCardDetail, PersonCardDocument } from "@felis/shared";
import { useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { cn } from "../lib/cn.ts";
import { documentDate } from "../library/file-format.ts";

function DocumentRow({
  doc,
  onOpen,
}: {
  doc: PersonCardDocument;
  onOpen: (path: string) => void;
}) {
  const { t, i18n } = useTranslation("people");
  return (
    <button
      type="button"
      onClick={() => onOpen(doc.path)}
      className="flex w-full items-center gap-3 px-3.5 py-2.5 text-left hover:bg-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
    >
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="truncate text-sm font-medium">{doc.name}</span>
        <span className="t3 text-xs">
          {documentDate(doc.date, i18n.language)}
        </span>
      </span>
      <span className="chip accent flex-none">
        {doc.type ?? t("card.documentUntyped")}
      </span>
    </button>
  );
}

function TypeFilters({
  types,
  current,
  onPick,
}: {
  types: readonly string[];
  current: string | null;
  onPick: (type: string | null) => void;
}) {
  const { t } = useTranslation("people");
  if (types.length === 0) return null;
  const items: readonly { key: string; value: string | null; label: string }[] =
    [
      { key: "all", value: null, label: t("card.documentsAll") },
      ...types.map((type) => ({ key: type, value: type, label: type })),
    ];
  return (
    <fieldset className="flex flex-wrap gap-1.5">
      <legend className="sr-only">{t("card.documentTypes")}</legend>
      {items.map((item) => (
        <button
          key={item.key}
          type="button"
          aria-pressed={current === item.value}
          onClick={() => onPick(item.value)}
          className={cn(
            "rounded-full border border-line px-3 py-1.5 text-[13px] text-ink-2 hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent",
            current === item.value && "border-line-2 bg-hover text-ink",
          )}
        >
          {item.label}
        </button>
      ))}
    </fieldset>
  );
}

/** The Documents tab: a card's files, filtered by type, opening the Files tab. */
export function CardDocuments({
  workspaceId,
  card,
}: {
  workspaceId: string;
  card: PersonCardDetail;
}) {
  const navigate = useNavigate();
  const [type, setType] = useState<string | null>(null);
  const types = [
    ...new Set(
      card.documents
        .map((doc) => doc.type)
        .filter((value): value is string => value !== null),
    ),
  ];
  const shown =
    type === null
      ? card.documents
      : card.documents.filter((doc) => doc.type === type);
  const open = (path: string) => {
    void navigate({
      to: "/w/$workspaceId/library",
      params: { workspaceId },
      search: { tab: "files", file: path },
    });
  };
  return (
    <div className="flex max-w-[720px] flex-col gap-3">
      <TypeFilters types={types} current={type} onPick={setType} />
      <ul className="flex flex-col divide-y divide-line overflow-hidden rounded-xl border border-line bg-surface">
        {shown.map((doc) => (
          <li key={doc.path}>
            <DocumentRow doc={doc} onOpen={open} />
          </li>
        ))}
      </ul>
    </div>
  );
}
