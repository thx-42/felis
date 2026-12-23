import { useRouterState } from "@tanstack/react-router";
import { Command } from "cmdk";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { useAgents } from "../agents/queries.ts";
import { useMe } from "../onboarding/queries.ts";
import { contentKinds } from "./content-entries.ts";
import { Glyph } from "./glyphs.tsx";
import { PaletteItem } from "./palette-item.tsx";
import type { SearchEntry, SearchKind } from "./search-entries.ts";
import { matchScore } from "./search-match.ts";
import { commandHeld, shortcutLabel } from "./shortcut.ts";
import { useSearchEntries } from "./use-search-entries.ts";
import { useTabs } from "./use-tabs.tsx";

const kinds: readonly SearchKind[] = [
  "rooms",
  "agents",
  ...contentKinds,
  "features",
];

/** Always offered: what the lists do not hold is looked for in what was said. */
const inMessages = "in-messages";

const groupClass =
  "[&_[cmdk-group-heading]]:px-2.5 [&_[cmdk-group-heading]]:pt-2.5 [&_[cmdk-group-heading]]:pb-1 [&_[cmdk-group-heading]]:text-xs [&_[cmdk-group-heading]]:font-medium [&_[cmdk-group-heading]]:text-ink-3";

/** One entry per open tab, in the tabs' order. */
function openEntries(
  entries: readonly SearchEntry[],
  hrefs: readonly string[],
) {
  return [...new Set(hrefs)].flatMap((href) => {
    const entry = entries.find((candidate) => candidate.href === href);
    return entry === undefined ? [] : [entry];
  });
}

function PaletteHelp() {
  const { t } = useTranslation("shell");
  return (
    <footer className="flex gap-4 border-t border-line px-4 py-2.5 text-xs text-ink-3">
      <span>
        <kbd className="kbd">↑</kbd> <kbd className="kbd">↓</kbd>{" "}
        {t("search.choose")}
      </span>
      <span>
        <kbd className="kbd">↵</kbd> {t("search.openHere")}
      </span>
      <span>
        <kbd className="kbd">{shortcutLabel("↵")}</kbd> {t("search.openNew")}
      </span>
    </footer>
  );
}

/** The last result: the same words, in the sessions of the first workspace. */
function SearchMessages({
  query,
  onChoose,
}: {
  query: string;
  onChoose: (href: string) => void;
}) {
  const { t } = useTranslation("shell");
  const path = useRouterState({ select: (state) => state.location.pathname });
  const first = useMe().data?.workspaces[0]?.id;
  const workspaceId = /^\/w\/([^/]+)/.exec(path)?.[1] ?? first;
  if (workspaceId === undefined) return null;
  return (
    <Command.Item
      value={inMessages}
      forceMount
      onSelect={() =>
        onChoose(
          `/w/${workspaceId}/library?tab=sessions&q=${encodeURIComponent(query)}`,
        )
      }
      className="row cursor-pointer text-sm text-ink-2 data-[selected=true]:bg-hover"
    >
      <Glyph name="search" className="size-5" />
      {t("search.inMessages", { query })}
    </Command.Item>
  );
}

/** The search itself; mounted while the palette is open, so it starts empty. */
function PaletteSearch({ onClose }: { onClose: () => void }) {
  const { t } = useTranslation("shell");
  const commandKey = useRef(false);
  const [query, setQuery] = useState("");
  const tabs = useTabs();
  const entries = useSearchEntries(true);
  const agents = useAgents().data?.agents ?? [];
  const byId = new Map(entries.map((entry) => [entry.id, entry]));
  const openHrefs = tabs.state.tabs.map((tab) => tab.href);
  const go = (href: string) => {
    tabs.open(href, commandKey.current);
    onClose();
  };
  const choose = (entry: SearchEntry) => go(entry.href);
  const item = (entry: SearchEntry) => (
    <PaletteItem
      key={entry.id}
      entry={entry}
      agent={agents.find((agent) => agent.id === entry.agentId)}
      query={query}
      isOpen={openHrefs.includes(entry.href)}
      onChoose={choose}
    />
  );
  const groups =
    query === ""
      ? [["open", openEntries(entries, openHrefs)] as const]
      : kinds.map(
          (kind) =>
            [kind, entries.filter((entry) => entry.kind === kind)] as const,
        );
  return (
    <Command
      label={t("search.label")}
      loop
      filter={(value, search) => {
        if (value === inMessages) return 0.01;
        const entry = byId.get(value);
        return entry === undefined
          ? 0
          : matchScore(entry.crumbs, entry.keywords, search);
      }}
      onKeyDown={(event) => {
        commandKey.current = commandHeld(event);
      }}
      onPointerDown={(event) => {
        commandKey.current = commandHeld(event);
      }}
    >
      <div className="flex h-14 items-center gap-3 border-b border-line px-[18px] text-ink-2">
        <Glyph name="search" />
        <Command.Input
          value={query}
          onValueChange={setQuery}
          placeholder={t("search.placeholder")}
          className="min-w-0 flex-1 border-0 bg-transparent py-1 text-base text-ink outline-none"
        />
        <kbd className="kbd">{t("search.escape")}</kbd>
      </div>
      <Command.List className="max-h-[400px] overflow-y-auto p-2">
        {query === "" ? null : (
          <Command.Empty className="p-6 text-center text-ink-3">
            {t("search.empty", { query })}
          </Command.Empty>
        )}
        {groups.map(([group, found]) => (
          <Command.Group
            key={group}
            heading={t(`search.groups.${group}`)}
            className={groupClass}
          >
            {found.map(item)}
          </Command.Group>
        ))}
        {query === "" ? null : <SearchMessages query={query} onChoose={go} />}
      </Command.List>
      <PaletteHelp />
    </Command>
  );
}

/**
 * ⌘K: a room, an agent or a feature, shown with where it lives
 * (vision.html, "Onglets et recherche").
 */
export function CommandPalette({
  open,
  onClose,
}: {
  open: boolean;
  /** Opened from "+": the choice always goes to a new tab. */
  onClose: () => void;
}) {
  const { t } = useTranslation("shell");
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const element = dialog.current;
    if (element === null) return;
    if (open && !element.open) {
      element.showModal();
      // The search is mounted in this same render: the field takes the focus
      // explicitly, so ⌘K/Ctrl K types at once whatever the page had focused.
      element.querySelector<HTMLInputElement>("input")?.focus();
    }
    if (!open && element.open) element.close();
  }, [open]);
  return (
    // biome-ignore lint/a11y/useKeyWithClickEvents: Escape already closes a modal dialog
    <dialog
      ref={dialog}
      aria-label={t("search.label")}
      onClose={onClose}
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
      className="m-dbox mx-auto mt-[12vh] w-[min(640px,calc(100vw-2rem))] overflow-hidden p-0"
    >
      {open ? <PaletteSearch onClose={onClose} /> : null}
    </dialog>
  );
}
