import { isMcpToolName } from "@felis/shared";
import { actsForOwner } from "../agents/personal-guard.ts";
import { guardSecret } from "../guard/guard.ts";
import { translate } from "../i18n/i18n.ts";
import { workspaceLocale } from "../i18n/workspace-locale.ts";
import type { Verdict } from "../permissions/authorize.ts";
import type { ExecuteDeps, Job } from "../runs/execute.ts";
import { agentItem, recordUses } from "../safe/agent-items.ts";
import { secretNamesIn } from "./secret-refs.ts";

type Gated = {
  verdict: Verdict;
  refusal?: string | undefined;
  guard?: string | undefined;
};

/**
 * A call that names logins as `{{vault:name}}` (D-096). Fixed rules first:
 * only a browser or MCP tool may carry one, and only a vault item the agent
 * may use (D-097); then the hidden guard reads where the request comes from, why and
 * how. A block is final and told to the human; otherwise authorize()'s
 * verdict stands.
 */
export async function gateSecrets(
  deps: ExecuteDeps,
  job: Job,
  call: { toolName: string; input: unknown; verdict: Verdict },
): Promise<Gated> {
  const names = secretNamesIn(call.input);
  if (names.length === 0 || call.verdict === "deny") {
    return { verdict: call.verdict };
  }
  const locale = workspaceLocale(deps.db, job.workspaceId);
  if (!actsForOwner(deps.db, job)) {
    return {
      verdict: "deny",
      refusal: translate(locale, "runs:model.guard.notOwner"),
    };
  }
  const deny = (refusal: string, guard?: string): Gated => ({
    verdict: "deny",
    refusal,
    ...(guard !== undefined && { guard }),
  });
  if (!isMcpToolName(call.toolName)) {
    return deny(translate(locale, "runs:model.guard.onlyTools"));
  }
  const rows = names.map((name) => agentItem(deps.db, job, name));
  const unknown = names.filter((_, index) => rows[index] === undefined);
  if (unknown.length > 0) {
    return deny(
      translate(locale, "runs:model.guard.unknown", {
        names: unknown.join(", "),
      }),
    );
  }
  const items = rows.flatMap((row) => (row ? [row] : []));
  const secrets = items.map((row) => ({
    name: row.name,
    description: row.description,
    sites: row.sites,
  }));
  const checked = await guardSecret(
    deps,
    job,
    { toolName: call.toolName, input: call.input, secrets },
    locale,
  );
  const itemIds = items.map((row) => row.id);
  if (!checked) {
    recordUses(deps.db, job, itemIds, { verdict: "allow", reason: "" });
    // A card never pays without a human saying yes, each time (D-097).
    const card = items.some((row) => row.kind === "card");
    return { verdict: card ? "ask" : call.verdict };
  }
  recordUses(deps.db, job, itemIds, {
    verdict: "block",
    reason: checked.blocked,
  });
  deps.notices?.guardBlocked(job, checked.blocked);
  return deny(
    translate(locale, "runs:model.guard.refused", { reason: checked.blocked }),
    checked.blocked,
  );
}
