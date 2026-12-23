import type { AgentSummary, HealthItem } from "@felis/shared";
import { useTranslation } from "react-i18next";
import { Icon } from "../kit/icon.tsx";
import { cn } from "../lib/cn.ts";
import { formatWhen } from "./format.ts";
import { ItemTile } from "./item-tile.tsx";
import { StatusDetail } from "./status-detail.tsx";

function toneClass(status: HealthItem["status"]): string | undefined {
  if (status === "ok") return "m-g";
  if (status === "warn") return "m-q";
  if (status === "err") return "m-r";
  return undefined;
}

/** One service of the status page; opened, it shows its facts and what to do. */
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
  const { t, i18n } = useTranslation("status");
  const when = formatWhen(
    item.since,
    item.status,
    Date.now(),
    t,
    i18n.language,
  );
  return (
    <div className="m-itm">
      <button
        type="button"
        className="m-row"
        aria-expanded={open}
        onClick={onToggle}
      >
        <ItemTile item={item} />
        <span className="m-tx">
          {item.name}
          <p>{when}</p>
        </span>
        <span className={cn("m-pc2", toneClass(item.status))}>
          {t(`status.${item.status}`)}
        </span>
        <Icon name={open ? "down" : "go"} />
      </button>
      {open ? (
        <div className="m-sbr">
          <StatusDetail
            item={item}
            workspaceId={workspaceId}
            agent={agent}
            asking={asking}
            onAsk={onAsk}
          />
        </div>
      ) : null}
    </div>
  );
}
