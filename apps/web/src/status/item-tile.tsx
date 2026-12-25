import type { HealthItem } from "@felis/shared";
import { Icon, type IconName } from "../kit/icon.tsx";

function iconOf(item: HealthItem): IconName {
  if (item.group === "providers") return "bolt";
  if (item.group === "gateway") return "msg";
  if (item.kind === "machine" || item.kind === "server") return "screen";
  if (item.kind === "database" || item.kind === "mcp") return "all";
  if (item.kind === "caldav") return "cal";
  if (item.kind === "gmail" || item.kind === "imap") return "msg";
  return "file";
}

/** A service's icon on its small square tile. */
export function ItemTile({ item, size }: { item: HealthItem; size?: number }) {
  return (
    <span
      className="m-ic"
      aria-hidden="true"
      style={size === undefined ? undefined : { width: size, height: size }}
    >
      <Icon name={iconOf(item)} />
    </span>
  );
}
