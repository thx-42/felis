import {
  type GatewayConnection,
  type GatewayConnectionConfig,
  type GatewayNetwork,
  type GatewayOverview,
  type GatewayStatus,
  IMESSAGE_DISK_ACCESS_ERROR,
  type ImessageMode,
  type SidebarMember,
  type WhatsAppMode,
  whatsappModeSchema,
} from "@felis/shared";
import type { TFunction } from "i18next";
import { i18n } from "../../i18n/i18n.ts";
import type { People } from "../../manage/queries.ts";
import type { WizardRequest } from "./types.ts";

/** The connection's config with one setting changed; the server replaces all of it. */
export function withConfig(
  connection: Pick<GatewayConnection, "config">,
  change: Partial<GatewayConnectionConfig>,
): GatewayConnectionConfig {
  return { ...connection.config, ...change };
}

export function networkName(network: GatewayNetwork): string {
  return i18n.t(`gateway:networks.${network}.name`);
}

/** "Telegram, Dev" when several connections share a network; "Telegram" otherwise. */
export function connectionLabel(
  connection: Pick<GatewayConnection, "network" | "name" | "accountLabel">,
  all: readonly Pick<GatewayConnection, "network">[],
): string {
  const name = networkName(connection.network);
  const same = all.filter((one) => one.network === connection.network);
  if (same.length < 2) return name;
  return [name, connection.name, connection.accountLabel]
    .filter(Boolean)
    .join(", ");
}

/** A card's accessible name, which always tells its connection apart. */
export function connectionAria(
  connection: Pick<GatewayConnection, "network" | "name" | "accountLabel">,
  all: readonly Pick<GatewayConnection, "network">[],
): string {
  const label = connectionLabel(connection, all);
  return label.includes(connection.name)
    ? label
    : `${networkName(connection.network)} — ${connection.name}`;
}

export function connectionSubtitle(connection: GatewayConnection): string {
  const name = networkName(connection.network);
  return connection.accountLabel
    ? `${name} · ${connection.accountLabel}`
    : name;
}

export const statusDot: Record<GatewayStatus, string> = {
  connected: "",
  connecting: "busy",
  error: "err",
  beta_pending: "warn",
  disconnected: "off",
};

/** The Mac bridge cannot read Messages: Full Disk Access is missing. */
export const needsDiskAccess = (connection: GatewayConnection) =>
  connection.lastError === IMESSAGE_DISK_ACCESS_ERROR;

/** The connection's last error, translated when the server stored a key. */
export function lastErrorText(connection: GatewayConnection): string | null {
  return needsDiskAccess(connection)
    ? i18n.t("gateway:errors.imessageDiskAccess")
    : connection.lastError;
}

export function statusLabel(status: GatewayStatus): string {
  return i18n.t(`gateway:status.${status}`);
}

export function agentsOf(people: People): SidebarMember[] {
  return people.members.filter(
    (member) => member.kind === "agent" && member.retired !== true,
  );
}

export function humansOf(people: People): SidebarMember[] {
  return people.members.filter((member) => member.kind === "human");
}

/** The workspace's owner, who is told when a shared connection fails. */
export function ownerNameOf(people: People): string {
  const ownerId = people.book.members.find(
    (member) => member.owner && !member.agent,
  )?.id;
  return (ownerId ? people.nameOf(ownerId) : "") || people.nameOf(people.self);
}

export function agentNameOf(
  connection: GatewayConnection,
  people: People,
): string {
  return people.nameOf(connection.agentMemberId) || connection.name;
}

export function linkOf(
  connection: GatewayConnection,
  memberId: string | null | undefined,
): GatewayConnection["links"][number] | undefined {
  return connection.links.find((link) => link.memberId === memberId);
}

/** Shared Telegram connections with an answering agent can invite guests. */
export function canInviteGuest(
  connection: Pick<
    GatewayConnection,
    "network" | "ownerMemberId" | "agentMemberId"
  >,
  overview: Pick<GatewayOverview, "canManage">,
): boolean {
  return (
    overview.canManage &&
    connection.network === "telegram" &&
    connection.ownerMemberId === null &&
    connection.agentMemberId !== null &&
    connection.agentMemberId !== ""
  );
}

function requestModeOf(
  connection: GatewayConnection,
): WhatsAppMode | ImessageMode | undefined {
  if (connection.network === "whatsapp") {
    const parsed = whatsappModeSchema.safeParse(connection.mode);
    return parsed.success ? parsed.data : undefined;
  }
  if (connection.network === "imessage") {
    return connection.mode === "photon" ? "photon" : undefined;
  }
  return undefined;
}

export function reconnectRequest(connection: GatewayConnection): WizardRequest {
  const mode = requestModeOf(connection);
  return {
    network: connection.network,
    ...(mode === undefined ? {} : { mode }),
    reconnect: connection,
  };
}

/** Who the pairing code must be sent to, when the network has an account label. */
export function pairingWho(
  connection: GatewayConnection,
  overview: GatewayOverview,
  t: TFunction<"gateway">,
): string {
  const machine = overview.macMachines.find(
    (one) => one.id === connection.config.machineId,
  );
  const account =
    connection.accountLabel ||
    connection.config.botUsername ||
    (connection.network === "imessage" ? machine?.imessageAccount : undefined);
  if (typeof account === "string" && account !== "") return account;
  const bots = ["telegram", "discord", "slack", "matrix"];
  return bots.includes(connection.network)
    ? t("pairing.fallbackBot")
    : t("pairing.fallbackNumber");
}
