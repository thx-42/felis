import type { HealthItem, Locale } from "@felis/shared";
import { z } from "zod";
import { actsForOwner, ownerOfMember } from "../agents/personal-guard.ts";
import type { Database } from "../db/database.ts";
import { isWorkspaceManager } from "../gateway/store-overview.ts";
import { perLocale, type TextKey, translate } from "../i18n/i18n.ts";
import { workspaceLocale } from "../i18n/workspace-locale.ts";
import { isInstanceAdmin } from "../machines/admin.ts";
import { hostDeviceId } from "../machines/host-device.ts";
import { authorize } from "../permissions/authorize.ts";
import { healthReport } from "./report.ts";

export const diagnoseToolName = "diagnose";

const specs = perLocale((locale: Locale) => ({
  [diagnoseToolName]: {
    description: translate(locale, "runs:tools.diagnose"),
    inputSchema: z.object({}),
  },
}));

export function diagnoseToolSpecs(locale: Locale) {
  return specs[locale];
}

type Where = {
  db: Database;
  workspaceId: string;
  agentMemberId: string;
  runId: string;
  threadId: string;
  hostLinkFile?: string | undefined;
};

/**
 * The human whose eyes the agent reads the state with: the owner of a
 * personal agent, working for them, who may repair (D-288). None otherwise.
 */
export function diagnosingUser(
  db: Database,
  where: Omit<Where, "db">,
): string | null {
  const owner = ownerOfMember(db, where.agentMemberId);
  if (owner === null || !actsForOwner(db, where)) return null;
  const may =
    isWorkspaceManager(db, where.workspaceId, owner) ||
    isInstanceAdmin(db, owner);
  return may ? owner : null;
}

const knownCodes = new Set([
  "GATEWAY_ERROR",
  "GATEWAY_SEND_FAILED",
  "PROVIDER_RUN_FAILED",
  "MACHINE_OFFLINE",
  "DOCKER_OFFLINE",
  "DATABASE_UNREACHABLE",
]);

function line(item: HealthItem, locale: Locale): string {
  const facts = item.facts
    .filter((fact) => fact.value !== "")
    .map((fact) => `${fact.key}: ${fact.value}`)
    .join(", ");
  const since = item.since === null ? "" : new Date(item.since).toISOString();
  const why =
    item.code === null
      ? ""
      : knownCodes.has(item.code)
        ? translate(locale, `runs:model.health.codes.${item.code}` as TextKey)
        : item.code;
  return translate(locale, "runs:model.health.item", {
    group: item.group,
    name: item.name,
    kind: item.kind,
    status: item.status,
    since,
    facts,
    why,
    recent: item.recent.length,
  });
}

/** The state of everything the agent's owner may repair, problems first. */
export async function diagnoseTool(
  where: Where,
): Promise<{ text: string; failed: boolean }> {
  const { db } = where;
  const locale = workspaceLocale(db, where.workspaceId);
  const self = {
    actorMemberId: where.agentMemberId,
    targetMemberId: where.agentMemberId,
  };
  const owner = diagnosingUser(db, where);
  if (authorize({ ...self, action: "health.read" }) !== "allow" || !owner) {
    return {
      text: translate(locale, "runs:model.refusedByRule"),
      failed: true,
    };
  }
  const report = healthReport(
    db,
    where.workspaceId,
    owner,
    Date.now(),
    await hostDeviceId(where.hostLinkFile),
  );
  const rank = { err: 0, warn: 1, off: 2, ok: 3 };
  const items = [...report.items].sort(
    (left, right) => rank[left.status] - rank[right.status],
  );
  const head = translate(locale, "runs:model.health.head", {
    at: new Date(report.checkedAt).toISOString(),
  });
  return {
    text: [head, ...items.map((item) => line(item, locale))].join("\n"),
    failed: false,
  };
}
