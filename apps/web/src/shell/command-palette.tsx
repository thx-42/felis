import { useRouterState } from "@tanstack/react-router";
import { Command } from "cmdk";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { useAgents } from "../agents/queries.ts";
import { Icon } from "../kit/icon.tsx";
import { useMe } from "../onboarding/queries.ts";
import { contentKinds } from "./content-entries.ts";
import { Glyph } from "./glyphs.tsx";
import { NewAgentItem, newAgentAction } from "./new-agent-row.tsx";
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
    <footer className="m-pal-help">
      <span>
        <kbd>↑</kbd> <kbd>↓</kbd> {t("search.choose")}
      </span>
      <span>
        <kbd>↵</kbd> {t("search.openHere")}
      </span>
      <span>
        <kbd>{shortcutLabel("↵")}</kbd> {t("search.openNew")}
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
      className="m-row"
    >
      <span className="m-pal-ic">
        <Glyph name="search" />
      </span>
      <span className="m-tx">{t("search.inMessages", { query })}</span>
    </Command.Item>
  );
}

function PaletteHead({ onClose }: { onClose: () => void }) {
  const { t } = useTranslation(["shell", "common"]);
  return (
    <div className="m-pal-head">
      <h2>{t("shell:search.title")}</h2>
      <button
        type="button"
        className="m-round"
        aria-label={t("common:close")}
        onClick={onClose}
      >
        <Icon name="x" />
      </button>
    </div>
  );
}

/** How well a line answers what is typed. */
function useScore(byId: ReadonlyMap<string, SearchEntry>) {
  const { t } = useTranslation("shell");
  return (value: string, search: string): number => {
    if (value === inMessages) return 0.01;
    if (value === newAgentAction) {
      return matchScore([t("agents.new")], [t("search.createWords")], search);
    }
    const entry = byId.get(value);
    return entry === undefined
      ? 0
      : matchScore(entry.crumbs, entry.keywords, search);
  };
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
      filter={useScore(byId)}
      onKeyDown={(event) => {
        commandKey.current = commandHeld(event);
      }}
      onPointerDown={(event) => {
        commandKey.current = commandHeld(event);
      }}
    >
      <PaletteHead onClose={onClose} />
      <div className="m-search">
        <Glyph name="search" />
        <Command.Input
          value={query}
          onValueChange={setQuery}
          placeholder={t("search.placeholder")}
        />
      </div>
      <Command.List className="m-pal-list">
        {query === "" ? null : (
          <Command.Empty className="m-pal-empty">
            {t("search.empty", { query })}
          </Command.Empty>
        )}
        {groups.map(([group, found]) => (
          <Command.Group
            key={group}
            heading={t(`search.groups.${group}`)}
            className="m-pal-group"
          >
            {found.map(item)}
          </Command.Group>
        ))}
        <NewAgentItem onClose={onClose} />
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
      // Escape is known before the dialog shuts, else a ⌘K right after is lost.
      onCancel={onClose}
      onClose={(event) => {
        // Told late: the search may be open again by then.
        if (!event.currentTarget.open) onClose();
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
      className="m-dbox m-pal mx-auto mt-[12vh] w-[min(640px,calc(100vw-2rem))] overflow-hidden"
    >
      {open ? <PaletteSearch onClose={onClose} /> : null}
    </dialog>
  );
}
