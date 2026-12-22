import {
  type GatewayNetwork,
  gatewayNetworks,
  type HealthItem,
} from "@felis/shared";
import type { CSSProperties } from "react";
import { networkColor } from "../settings/gateway/network-badge.tsx";

const networkMarks: Record<GatewayNetwork, string> = {
  telegram: "T",
  discord: "D",
  whatsapp: "W",
  imessage: "i",
  matrix: "M",
  slack: "S",
};

const kindMarks: Record<string, string> = {
  server: "S",
  database: "DB",
  machine: "⌘",
  mcp: "M",
  gmail: "G",
  imap: "I",
  caldav: "C",
  webhook: "W",
};

function isNetwork(value: string): value is GatewayNetwork {
  return (gatewayNetworks as readonly string[]).includes(value);
}

function markOf(item: HealthItem): string {
  if (item.group === "gateway" && isNetwork(item.kind)) {
    return networkMarks[item.kind];
  }
  const known = kindMarks[item.kind];
  if (known !== undefined) return known;
  return item.name.slice(0, 2).toUpperCase();
}

function colorOf(item: HealthItem): string {
  if (item.group === "gateway" && isNetwork(item.kind)) {
    return networkColor(item.kind);
  }
  if (item.group === "providers") return "var(--accent)";
  if (item.group === "sensors") return "var(--warn)";
  if (item.group === "tools") return "var(--ink-2)";
  if (item.kind === "database") return "var(--accent)";
  return "var(--ink-2)";
}

/** A service's monogram on a tinted tile, as in the status mockup. */
export function ItemTile({
  item,
  size = 32,
}: {
  item: HealthItem;
  size?: number;
}) {
  const color = colorOf(item);
  const mark = markOf(item);
  const style: CSSProperties = {
    width: size,
    height: size,
    borderRadius: Math.round(size * 0.28),
    color,
    background: `color-mix(in oklab, ${color} 17%, var(--raised))`,
    fontSize: mark.length > 1 ? size * 0.3 : size * 0.45,
  };
  return (
    <span
      aria-hidden="true"
      className="grid flex-none place-items-center font-bold tracking-[-0.03em]"
      style={style}
    >
      {mark}
    </span>
  );
}
