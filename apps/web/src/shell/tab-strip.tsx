import { type KeyboardEvent, useState } from "react";
import { useTranslation } from "react-i18next";
import { cn } from "../lib/cn.ts";
import { CloseIcon } from "../ui/close-icon.tsx";
import { Glyph } from "./glyphs.tsx";
import { shortcutLabel } from "./shortcut.ts";
import { SideSwitch } from "./side-switch.tsx";
import { useTabFace } from "./tab-label.tsx";
import { type Tab, tabNameLength } from "./tabs-model.ts";
import { useTabs } from "./use-tabs.tsx";

function TabItem({
  tab,
  active,
  closable,
}: {
  tab: Tab;
  active: boolean;
  closable: boolean;
}) {
  const { t } = useTranslation("shell");
  const { activate, close, rename } = useTabs();
  const face = useTabFace(tab.href);
  const [renaming, setRenaming] = useState(false);
  const crumbs =
    face.context === undefined ? face.name : `${face.context} › ${face.name}`;
  return (
    <div
      className={cn(
        "group relative flex h-8 w-56 flex-none items-center rounded-sm text-[13px]",
        active
          ? "bg-hover text-ink"
          : "text-ink-3 hover:bg-raised hover:text-ink-2",
      )}
    >
      {renaming ? (
        <TabNameInput
          initial={tab.name ?? crumbs}
          onDone={(name) => {
            setRenaming(false);
            if (name !== undefined && name !== crumbs) rename(tab.id, name);
          }}
        />
      ) : (
        <button
          type="button"
          role="tab"
          aria-selected={active}
          tabIndex={active ? 0 : -1}
          data-tab-id={tab.id}
          title={`${tab.name ?? crumbs}\n${t("tabStrip.rename")}`}
          onClick={() => activate(tab.id)}
          onDoubleClick={() => setRenaming(true)}
          onAuxClick={(event) => {
            if (event.button === 1 && closable) close(tab.id);
          }}
          className="flex min-w-0 flex-1 items-center gap-2 self-stretch pl-3 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
        >
          {face.graphic}
          <span className="min-w-0 flex-1 truncate font-medium">
            {tab.name !== undefined || face.context === undefined ? null : (
              <small className="mr-1 text-xs font-normal text-ink-3">
                {face.context} ›
              </small>
            )}
            {tab.name ?? (face.name || t("tabStrip.loading"))}
          </span>
          {face.unread && !active ? (
            <span
              role="img"
              aria-label={t("tabStrip.unread")}
              className="size-2 flex-none rounded-full bg-accent"
            />
          ) : null}
        </button>
      )}
      {closable ? (
        <button
          type="button"
          aria-label={t("tabStrip.close")}
          title={t("tabStrip.close")}
          onClick={() => close(tab.id)}
          className={cn(
            "mr-0.5 grid size-8 flex-none place-items-center rounded-xs text-ink-3 hover:bg-line-2 hover:text-ink focus-visible:opacity-100",
            active
              ? "opacity-100"
              : "opacity-0 group-hover:opacity-100 [@media(hover:none)]:opacity-100",
          )}
        >
          <CloseIcon size={14} />
        </button>
      ) : null}
    </div>
  );
}

function TabNameInput({
  initial,
  onDone,
}: {
  initial: string;
  /** Without a value, the name stays as it was. */
  onDone: (name?: string) => void;
}) {
  const { t } = useTranslation("shell");
  return (
    <input
      // biome-ignore lint/a11y/noAutofocus: it appears because one asked to type.
      autoFocus
      aria-label={t("tabStrip.name")}
      defaultValue={initial}
      maxLength={tabNameLength}
      onFocus={(event) => event.currentTarget.select()}
      onBlur={(event) => onDone(event.currentTarget.value)}
      onKeyDown={(event) => {
        event.stopPropagation();
        if (event.key === "Enter" && !event.nativeEvent.isComposing)
          onDone(event.currentTarget.value);
        if (event.key === "Escape") onDone();
      }}
      className="input mx-1 h-7 min-w-0 flex-1 px-2"
    />
  );
}

/** The open tabs across the top, on a computer (vision.html, "Onglets et recherche"). */
export function TabStrip({ onSearch }: { onSearch: () => void }) {
  const { t } = useTranslation("shell");
  const { state, cycle, duplicate } = useTabs();
  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const delta = { ArrowRight: 1, ArrowLeft: -1 }[event.key];
    if (delta === undefined) return;
    event.preventDefault();
    cycle(delta);
    const list = event.currentTarget;
    // The new active tab takes the focus once rendered.
    requestAnimationFrame(() =>
      list.querySelector<HTMLElement>('[aria-selected="true"]')?.focus(),
    );
  };
  return (
    <div // The empty part of the strip moves the Mac app's window; what is on it stays clickable.
      className="hidden h-11 flex-none items-center gap-1.5 border-b border-line bg-panel px-2 [-webkit-app-region:drag] md:flex [&_button]:[-webkit-app-region:no-drag] [&_input]:[-webkit-app-region:no-drag]"
    >
      <div
        role="tablist"
        aria-label={t("tabStrip.label")}
        onKeyDown={onKeyDown}
        className="flex min-w-0 items-center gap-1 overflow-x-auto"
      >
        {state.tabs.map((tab) => (
          <TabItem
            key={tab.id}
            tab={tab}
            active={tab.id === state.activeId}
            closable={state.tabs.length > 1}
          />
        ))}
      </div>
      <button
        type="button"
        aria-label={t("tabStrip.new")}
        title={t("tabStrip.new")}
        onClick={duplicate}
        className="icon-btn flex-none"
      >
        +
      </button>
      <button
        type="button"
        onClick={onSearch}
        className="ml-auto flex h-8 w-44 lg:w-72 flex-none items-center gap-2 rounded-sm border border-line bg-raised px-3 text-[13px] text-ink-3 hover:bg-hover"
      >
        <Glyph name="search" />
        {t("search.open")}
        <kbd className="ml-auto">{shortcutLabel("K")}</kbd>
      </button>
      <SideSwitch />
    </div>
  );
}
