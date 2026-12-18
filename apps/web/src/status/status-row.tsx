import type { AgentSummary, HealthItem } from "@felis/shared";
import { useTranslation } from "react-i18next";
import { cn } from "../lib/cn.ts";
import { LineIcon } from "../ui/line-icon.tsx";
import { formatWhen } from "./format.ts";
import { ItemTile } from "./item-tile.tsx";
import { StatusDetail } from "./status-detail.tsx";

const chevron = "M9 6l6 6-6 6";

const statusDot: Record<HealthItem["status"], string> = {
  ok: "",
  warn: "warn",
  err: "err",
  off: "off",
};

function RowMain({
  item,
  problem,
  open,
  onToggle,
}: {
  item: HealthItem;
  problem: boolean;
  open: boolean;
  onToggle: () => void;
}) {
  const { t, i18n } = useTranslation("status");
  const when = formatWhen(
    item.since,
    item.status,
    Date.now(),
    t,
    i18n.language,
  );
  return (
    <button
      type="button"
      aria-expanded={problem ? open : undefined}
      onClick={problem ? onToggle : undefined}
      className={cn(
        "flex min-h-14 w-full items-center gap-3 px-3.5 py-2 text-left text-ink",
        problem && "cursor-pointer hover:bg-hover",
      )}
    >
      <ItemTile item={item} size={32} />
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <b className="truncate font-medium">{item.name}</b>
        <span className="flex flex-wrap items-center gap-1.5 text-xs text-ink-3">
          <span
            aria-hidden="true"
            className={cn("dot", statusDot[item.status])}
          />
          <b
            className={cn(
              "text-xs font-medium",
              item.status === "err" && "text-danger",
              item.status === "warn" && "text-warn",
            )}
          >
            {t(`status.${item.status}`)}
          </b>
          <span>· {when}</span>
        </span>
      </span>
      {problem ? (
        <LineIcon
          d={chevron}
          className={cn(
            "size-4 flex-none text-ink-3 transition-transform",
            open && "rotate-90",
          )}
        />
      ) : null}
    </button>
  );
}

/** One service of the status page; a problem opens its detail right under it. */
export function StatusRow({
  item,
  workspaceId,
  open,
  onToggle,
  agent,
  asking,
  onAsk,
}: {
  item: HealthItem;
  workspaceId: string;
  open: boolean;
  onToggle: () => void;
  agent: AgentSummary | undefined;
  asking: boolean;
  onAsk: (item: HealthItem) => void;
}) {
  const problem = item.status === "err" || item.status === "warn";
  return (
    <div
      className={cn(
        "status-row",
        item.status === "err" && "bad",
        item.status === "warn" && "meh",
        open && problem && "open",
      )}
    >
      <RowMain item={item} problem={problem} open={open} onToggle={onToggle} />
      {open && problem ? (
        <StatusDetail
          item={item}
          workspaceId={workspaceId}
          agent={agent}
          asking={asking}
          onAsk={onAsk}
        />
      ) : null}
    </div>
  );
}
