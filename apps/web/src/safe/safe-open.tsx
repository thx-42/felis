import type {
  SafeItemKind,
  SafeItemSummary,
  SafeView,
  SidebarMember,
} from "@felis/shared";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { ButtonMenu } from "../app-views/menu.tsx";
import { useSidebar } from "../app-views/queries.ts";
import { cn } from "../lib/cn.ts";
import { Input } from "../ui/input.tsx";
import { ItemForm } from "./item-form.tsx";
import { ItemView } from "./item-view.tsx";
import { useSafeContents } from "./queries.ts";
import { type Filter, Filters } from "./safe-filters.tsx";
import { KindMark } from "./safe-labels.tsx";
import { SafesDialog } from "./safes-dialog.tsx";

/** What the right column shows. */
export type Pane =
  | { show: "item"; id: string }
  | { show: "edit"; id: string }
  | { show: "new"; kind: Exclude<SafeItemKind, "passkey"> }
  | { show: "safes" }
  | { show: "nothing" };

function matches(
  item: SafeItemSummary,
  filter: Filter,
  search: string,
): boolean {
  const text =
    `${item.name} ${item.subtitle} ${item.sites.join(" ")}`.toLowerCase();
  if (search && !text.includes(search.toLowerCase())) return false;
  if (filter.by === "safe") return item.safeId === filter.id;
  if (filter.by === "kind") return item.kind === filter.kind;
  if (filter.by === "blocked") return item.blocked > 0;
  return true;
}

function ItemRow({
  item,
  on,
  onOpen,
}: {
  item: SafeItemSummary;
  on: boolean;
  onOpen: () => void;
}) {
  const { t } = useTranslation("safe");
  const agents = item.allAgents
    ? t("open.allAgents")
    : t("open.agents", { count: item.agentIds.length });
  return (
    <button
      type="button"
      onClick={onOpen}
      aria-current={on ? "true" : undefined}
      className={cn("row w-full gap-3 px-2.5 py-2 text-left", on && "on")}
    >
      <KindMark kind={item.kind} />
      <span className="min-w-0 flex-1">
        <strong className="block truncate font-medium">{item.name}</strong>
        <small className="t3 block truncate text-xs">
          {[item.subtitle, ...item.sites].filter(Boolean).join(" · ")}
        </small>
      </span>
      {item.blocked > 0 ? (
        <span className="chip text-danger">
          {t("open.blockedBadge", { count: item.blocked })}
        </span>
      ) : (
        <span className="t3 num text-xs">{agents}</span>
      )}
    </button>
  );
}

function NewMenu({
  onPick,
}: {
  onPick: (kind: Exclude<SafeItemKind, "passkey">) => void;
}) {
  const { t } = useTranslation("safe");
  return (
    <ButtonMenu
      label={t("open.add")}
      className="btn btn-accent w-full flex-none max-md:min-h-[var(--touch)]"
      entries={(["login", "secret", "card"] as const).map((kind) => ({
        label: t(`kinds.${kind}`),
        onSelect: () => onPick(kind),
      }))}
    >
      + {t("open.add")}
    </ButtonMenu>
  );
}

function PaneView({
  workspaceId,
  pane,
  setPane,
  safes,
  members,
}: {
  workspaceId: string;
  pane: Pane;
  setPane: (pane: Pane) => void;
  safes: SafeView[];
  members: SidebarMember[];
}) {
  const { t } = useTranslation("safe");
  return pane.show === "item" ? (
    <ItemView
      // What was revealed of one item must not stay revealed on the next.
      key={pane.id}
      workspaceId={workspaceId}
      itemId={pane.id}
      members={members}
      onEdit={() => setPane({ show: "edit", id: pane.id })}
      onGone={() => setPane({ show: "nothing" })}
    />
  ) : pane.show === "edit" || pane.show === "new" ? (
    <ItemForm
      workspaceId={workspaceId}
      pane={pane}
      safes={safes}
      members={members}
      onDone={(id) => setPane(id ? { show: "item", id } : { show: "nothing" })}
    />
  ) : (
    <p className="t3 text-sm">{t("open.pick")}</p>
  );
}

/** The open vault: filters, the list, and the selected item (mockup § 3). */
export function SafeOpen({ workspaceId }: { workspaceId: string }) {
  const { t } = useTranslation("safe");
  const contents = useSafeContents(workspaceId, true);
  const sidebar = useSidebar(workspaceId);
  const [filter, setFilter] = useState<Filter>({ by: "all" });
  const [search, setSearch] = useState("");
  const [pane, setPane] = useState<Pane>({ show: "nothing" });
  if (!contents.data) return null;
  const { safes, items } = contents.data;
  const shown = items.filter((item) => matches(item, filter, search));
  const members = sidebar.data?.members ?? [];
  const selected =
    pane.show === "item" || pane.show === "edit" ? pane.id : undefined;
  return (
    <div className="relative grid min-h-0 flex-1 grid-cols-1 overflow-auto md:grid-cols-[208px_340px_minmax(0,1fr)] md:overflow-hidden">
      <div className="flex flex-col gap-2 overflow-auto border-line px-2.5 py-3.5 md:border-r">
        <Filters
          safes={safes}
          items={items}
          filter={filter}
          setFilter={setFilter}
          onManage={() => setPane({ show: "safes" })}
        />
      </div>
      <div className="flex flex-col gap-2.5 overflow-auto border-line px-2.5 pt-3.5 md:border-r">
        <div className="relative">
          <span className="t3 pointer-events-none absolute left-[11px] top-[11px] flex">
            <svg
              width="15"
              height="15"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.7"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="M11 4.5a6.5 6.5 0 1 0 0 13 6.5 6.5 0 0 0 0-13zM20 20l-4-4" />
            </svg>
          </span>
          <Input
            type="search"
            placeholder={t("open.search")}
            aria-label={t("open.search")}
            className="pl-[34px]"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
          />
        </div>
        <NewMenu onPick={(kind) => setPane({ show: "new", kind })} />
        {shown.length === 0 ? (
          <p className="t3 text-sm">{t("open.empty")}</p>
        ) : null}
        <div className="flex flex-col gap-0.5">
          {shown.map((item) => (
            <ItemRow
              key={item.id}
              item={item}
              on={item.id === selected}
              onOpen={() => setPane({ show: "item", id: item.id })}
            />
          ))}
        </div>
      </div>
      <div className="overflow-auto px-8 py-6">
        <PaneView
          workspaceId={workspaceId}
          pane={pane}
          setPane={setPane}
          safes={safes}
          members={members}
        />
      </div>
      {pane.show === "safes" ? (
        <SafesDialog
          workspaceId={workspaceId}
          safes={safes}
          members={members}
          onClose={() => setPane({ show: "nothing" })}
        />
      ) : null}
    </div>
  );
}
