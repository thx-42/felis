import type { SafeItemSummary, SafeView, SidebarMember } from "@felis/shared";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { ButtonMenu } from "../app-views/menu.tsx";
import { useSidebar } from "../app-views/queries.ts";
import { SearchField } from "../kit/controls.tsx";
import { ItemForm } from "./item-form.tsx";
import { ItemPan } from "./item-pan.tsx";
import type { NewKind } from "./kind-fields.tsx";
import { useSafeContents } from "./queries.ts";
import { type Filter, Filters } from "./safe-filters.tsx";
import { SharedSafes } from "./shared-safes.tsx";

/** Under this many, everything is in sight: nothing to search. */
const fewItems = 5;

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

export function NewMenu({ onPick }: { onPick: (kind: NewKind) => void }) {
  const { t } = useTranslation("safe");
  return (
    <ButtonMenu
      label={t("open.add")}
      className="m-bt"
      entries={(["login", "secret", "card"] as const).map((kind) => ({
        label: t(`kinds.${kind}`),
        onSelect: () => onPick(kind),
      }))}
    >
      {t("open.add")}
    </ButtonMenu>
  );
}

/** What the guard refused lately, in a sentence that shows which items. */
function GuardNote({
  items,
  on,
  onToggle,
}: {
  items: SafeItemSummary[];
  on: boolean;
  onToggle: () => void;
}) {
  const { t } = useTranslation("safe");
  const count = items.reduce((sum, item) => sum + item.blocked, 0);
  if (count === 0) return null;
  return (
    <p className="m-guard">
      {t("open.guard", { count })}{" "}
      <button type="button" aria-pressed={on} onClick={onToggle}>
        {t(on ? "open.showAll" : "open.showBlocked")}
      </button>
    </p>
  );
}

type ListProps = {
  workspaceId: string;
  safes: SafeView[];
  items: SafeItemSummary[];
  members: SidebarMember[];
};

function List({
  opened,
  setOpened,
  ...props
}: ListProps & {
  opened: string | undefined;
  setOpened: (id: string | undefined) => void;
}) {
  const { t } = useTranslation("safe");
  const [filter, setFilter] = useState<Filter>({ by: "all" });
  const [search, setSearch] = useState("");
  const { items, safes } = props;
  const shown = items.filter((item) => matches(item, filter, search));
  return (
    <>
      {items.length > fewItems ? (
        <>
          <SearchField
            placeholder={t("open.search")}
            value={search}
            onChange={setSearch}
          />
          <Filters {...{ safes, items, filter, setFilter }} />
        </>
      ) : null}
      {shown.length === 0 ? (
        <p className="m-guard">
          {t(items.length === 0 ? "open.none" : "open.empty")}
        </p>
      ) : null}
      {shown.map((item) => (
        <ItemPan
          key={item.id}
          item={item}
          open={item.id === opened}
          onToggle={() => setOpened(item.id === opened ? undefined : item.id)}
          workspaceId={props.workspaceId}
          safes={safes}
          members={props.members}
        />
      ))}
      <GuardNote
        items={items}
        on={filter.by === "blocked"}
        onToggle={() =>
          setFilter({ by: filter.by === "blocked" ? "all" : "blocked" })
        }
      />
    </>
  );
}

/** The open vault: each item opens on the spot, the shared vaults are at the foot. */
export function SafeOpen({
  workspaceId,
  creating,
  onCreated,
}: {
  workspaceId: string;
  creating: NewKind | undefined;
  onCreated: () => void;
}) {
  const contents = useSafeContents(workspaceId, true);
  const members = useSidebar(workspaceId).data?.members ?? [];
  const [opened, setOpened] = useState<string>();
  if (!contents.data) return null;
  const { safes, items, uses, usesCount } = contents.data;
  return (
    <>
      <List {...{ workspaceId, safes, items, members, opened, setOpened }} />
      <SharedSafes
        {...{ workspaceId, safes, members, items, uses, usesCount }}
      />
      {creating ? (
        <ItemForm
          {...{ workspaceId, safes, members }}
          kind={creating}
          known={undefined}
          onClose={onCreated}
          onSaved={(id) => {
            setOpened(id);
            onCreated();
          }}
        />
      ) : null}
    </>
  );
}
