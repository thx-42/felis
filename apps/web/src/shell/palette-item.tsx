import type { AgentSummary } from "@felis/shared";
import { Command } from "cmdk";
import { useTranslation } from "react-i18next";
import { AgentCat } from "../avatar/cat-avatar.tsx";
import { Glyph } from "./glyphs.tsx";
import type { SearchEntry } from "./search-entries.ts";
import { highlightRanges } from "./search-match.ts";

/** One crumb, with the typed words underlined. */
function Crumb({
  text,
  query,
  last,
}: {
  text: string;
  query: string;
  last: boolean;
}) {
  const parts: { text: string; marked: boolean; at: number }[] = [];
  let cursor = 0;
  for (const [start, end] of highlightRanges(text, query)) {
    if (start > cursor) {
      parts.push({
        text: text.slice(cursor, start),
        marked: false,
        at: cursor,
      });
    }
    parts.push({ text: text.slice(start, end), marked: true, at: start });
    cursor = end;
  }
  if (cursor < text.length) {
    parts.push({ text: text.slice(cursor), marked: false, at: cursor });
  }
  return (
    <span className={last ? "font-semibold text-ink" : undefined}>
      {parts.map((part) =>
        part.marked ? (
          <mark
            key={part.at}
            className="bg-transparent text-accent underline underline-offset-2"
          >
            {part.text}
          </mark>
        ) : (
          part.text
        ),
      )}
    </span>
  );
}

function EntryGraphic({
  entry,
  agent,
}: {
  entry: SearchEntry;
  agent: AgentSummary | undefined;
}) {
  if (entry.icon === "agent" && agent !== undefined) {
    return <AgentCat agent={agent} size={24} />;
  }
  const glyph = entry.icon === "agent" ? "agents" : entry.icon;
  return <Glyph name={glyph} className="size-5 text-ink-2" />;
}

/** A result: its icon and its breadcrumb, "Maison › # voyages › Archiviste". */
export function PaletteItem({
  entry,
  agent,
  query,
  isOpen,
  onChoose,
}: {
  entry: SearchEntry;
  agent: AgentSummary | undefined;
  query: string;
  isOpen: boolean;
  onChoose: (entry: SearchEntry) => void;
}) {
  const { t } = useTranslation("shell");
  return (
    <Command.Item
      value={entry.id}
      aria-label={entry.crumbs.join(" › ")}
      onSelect={() => onChoose(entry)}
      className="row cursor-pointer data-[selected=true]:bg-hover"
    >
      <span className="grid w-6 flex-none place-items-center">
        <EntryGraphic entry={entry} agent={agent} />
      </span>
      <span className="flex min-w-0 flex-wrap items-center gap-1 text-sm text-ink-2">
        {entry.crumbs.map((crumb, index) => (
          <span
            key={entry.crumbs.slice(0, index + 1).join(" › ")}
            className="flex items-center gap-1 whitespace-nowrap"
          >
            {index === 0 ? null : <span aria-hidden="true">›</span>}
            <Crumb
              text={crumb}
              query={query}
              last={index === entry.crumbs.length - 1}
            />
          </span>
        ))}
      </span>
      {isOpen && query !== "" ? (
        <span className="chip ml-auto">{t("search.opened")}</span>
      ) : null}
    </Command.Item>
  );
}
