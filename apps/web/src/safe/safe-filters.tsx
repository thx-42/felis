import {
  type SafeItemKind,
  type SafeItemSummary,
  type SafeView,
  safeItemKinds,
} from "@felis/shared";
import { useTranslation } from "react-i18next";
import { useSafeName } from "./safe-labels.tsx";

export type Filter =
  | { by: "all" }
  | { by: "safe"; id: string }
  | { by: "kind"; kind: SafeItemKind }
  | { by: "blocked" };

function Chip(props: { on: boolean; label: string; onClick: () => void }) {
  return (
    <button
      type="button"
      aria-pressed={props.on}
      className={props.on ? "m-on" : undefined}
      onClick={props.onClick}
    >
      {props.label}
    </button>
  );
}

/** By vault, then by kind: only what holds something. */
export function Filters(props: {
  safes: SafeView[];
  items: SafeItemSummary[];
  filter: Filter;
  setFilter: (filter: Filter) => void;
}) {
  const { t } = useTranslation("safe");
  const safeName = useSafeName();
  const { items, filter, setFilter } = props;
  const kinds = safeItemKinds.filter((kind) =>
    items.some((item) => item.kind === kind),
  );
  return (
    <nav aria-label={t("open.filters")} className="m-chips">
      <Chip
        on={filter.by === "all"}
        label={t("open.all")}
        onClick={() => setFilter({ by: "all" })}
      />
      {props.safes.length > 1
        ? props.safes.map((safe) => (
            <Chip
              key={safe.id}
              on={filter.by === "safe" && filter.id === safe.id}
              label={safeName(safe)}
              onClick={() => setFilter({ by: "safe", id: safe.id })}
            />
          ))
        : null}
      {kinds.length > 1
        ? kinds.map((kind) => (
            <Chip
              key={kind}
              on={filter.by === "kind" && filter.kind === kind}
              label={t(`kinds.${kind}`)}
              onClick={() => setFilter({ by: "kind", kind })}
            />
          ))
        : null}
    </nav>
  );
}
