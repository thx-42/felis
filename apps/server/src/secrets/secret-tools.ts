import type { Locale } from "@felis/shared";
import { z } from "zod";
import { actsForOwner } from "../agents/personal-guard.ts";
import type { Database } from "../db/database.ts";
import { perLocale, translate } from "../i18n/i18n.ts";
import { workspaceLocale } from "../i18n/workspace-locale.ts";
import { authorize } from "../permissions/authorize.ts";
import { agentFields, agentItems } from "../safe/agent-items.ts";

export const secretToolName = "list_secrets";

const specs = perLocale((locale: Locale) => ({
  [secretToolName]: {
    description: translate(locale, "runs:tools.listSecrets"),
    inputSchema: z.object({}),
  },
}));

export function secretToolSpecs(locale: Locale) {
  return specs[locale];
}

type Where = {
  db: Database;
  workspaceId: string;
  agentMemberId: string;
  runId: string;
  threadId: string;
};

/** The logins kept for the agents: names, uses and sites, never a value. */
export function listSecretsTool(where: Where): {
  text: string;
  failed: boolean;
} {
  const locale = workspaceLocale(where.db, where.workspaceId);
  const self = {
    actorMemberId: where.agentMemberId,
    targetMemberId: where.agentMemberId,
  };
  if (
    authorize({ ...self, action: "secret.list" }) !== "allow" ||
    !actsForOwner(where.db, where)
  ) {
    return {
      text: translate(locale, "runs:model.refusedByRule"),
      failed: true,
    };
  }
  const rows = agentItems(where.db, where);
  if (rows.length === 0) {
    return {
      text: translate(locale, "runs:model.secrets.none"),
      failed: false,
    };
  }
  const lines = rows.map((row) =>
    translate(locale, "runs:model.secrets.item", {
      name: row.name,
      kind: translate(locale, `runs:model.secrets.kinds.${row.kind}`),
      fields:
        agentFields[row.kind]
          .slice(1)
          .map((field) => `{{vault:${row.name}.${field}}}`)
          .join(", ") || "—",
      description: row.description || "—",
      sites: row.sites.join(", ") || "—",
    }),
  );
  const text = `${translate(locale, "runs:model.secrets.how")}\n${lines.join("\n")}`;
  return { text, failed: false };
}
