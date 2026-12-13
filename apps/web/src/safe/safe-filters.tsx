import {
  type SafeItemKind,
  type SafeItemSummary,
  type SafeView,
  safeItemKinds,
} from "@felis/shared";
import { useTranslation } from "react-i18next";
import { cn } from "../lib/cn.ts";
import { useSafeName } from "./safe-labels.tsx";

export type Filter =
  | { by: "all" }
  | { by: "safe"; id: string }
  | { by: "kind"; kind: SafeItemKind }
  | { by: "blocked" };

function FilterButton(props: {
  on: boolean;
  label: string;
  count: number;
  danger?: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      aria-pressed={props.on}
      onClick={props.onClick}
      className={cn("nav-item h-[34px] w-full text-left", props.on && "on")}
    >
      {props.danger ? <span aria-hidden="true" className="dot err" /> : null}
      <span className="flex-1">{props.label}</span>
      <span className="t3 num text-xs font-medium">{props.count}</span>
    </button>
  );
}

function GearIcon() {
  return (
    <svg
      width="14"
      height="14"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M12 8.5a3.5 3.5 0 1 0 0 7 3.5 3.5 0 0 0 0-7zM19.4 13.5a7.5 7.5 0 0 0 0-3l1.9-1.5-2-3.4-2.3.9a7.5 7.5 0 0 0-2.6-1.5L14 2.5h-4l-.4 2.5A7.5 7.5 0 0 0 7 6.5l-2.3-.9-2 3.4 1.9 1.5a7.5 7.5 0 0 0 0 3l-1.9 1.5 2 3.4 2.3-.9a7.5 7.5 0 0 0 2.6 1.5l.4 2.5h4l.4-2.5a7.5 7.5 0 0 0 2.6-1.5l2.3.9 2-3.4z" />
    </svg>
  );
}

export function Filters(props: {
  safes: SafeView[];
  items: SafeItemSummary[];
  filter: Filter;
  setFilter: (filter: Filter) => void;
  onManage: () => void;
}) {
  const { t } = useTranslation("safe");
  const safeName = useSafeName();
  const { items, filter, setFilter } = props;
  const heading = "eyebrow px-2.5 pb-1.5 pt-4";
  return (
    <nav aria-label={t("open.filters")} className="flex flex-col gap-0.5">
      <FilterButton
        on={filter.by === "all"}
        label={t("open.all")}
        count={items.length}
        onClick={() => setFilter({ by: "all" })}
      />
      <div className="flex items-end justify-between pr-1">
        <h2 className={heading}>{t("open.safes")}</h2>
        <button
          type="button"
          aria-label={t("open.manage")}
          title={t("open.manage")}
          onClick={props.onManage}
          className="icon-btn size-[26px]"
        >
          <GearIcon />
        </button>
      </div>
      {props.safes.map((safe) => (
        <FilterButton
          key={safe.id}
          on={filter.by === "safe" && filter.id === safe.id}
          label={safeName(safe)}
          count={safe.itemCount}
          onClick={() => setFilter({ by: "safe", id: safe.id })}
        />
      ))}
      <h2 className={heading}>{t("open.kinds")}</h2>
      {safeItemKinds.map((kind) => (
        <FilterButton
          key={kind}
          on={filter.by === "kind" && filter.kind === kind}
          label={t(`kinds.${kind}`)}
          count={items.filter((item) => item.kind === kind).length}
          onClick={() => setFilter({ by: "kind", kind })}
        />
      ))}
      <h2 className={heading}>{t("open.guard")}</h2>
      <FilterButton
        danger
        on={filter.by === "blocked"}
        label={t("open.blocked")}
        count={items.filter((item) => item.blocked > 0).length}
        onClick={() => setFilter({ by: "blocked" })}
      />
    </nav>
  );
}
