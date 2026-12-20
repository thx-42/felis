import type { Locale } from "@felis/shared";
import { and, eq } from "drizzle-orm";
import type { Database } from "../db/database.ts";
import { agent, gatewayLink, member, user } from "../db/schema.ts";
import { translate } from "../i18n/i18n.ts";
import { connectionAgentName } from "./conversation.ts";
import type { GatewayConnectionRow } from "./types.ts";

/** How adapters leave a mention: the messaging account's id, never its name. */
const mentionToken = /<@!?([\w.-]+)>/g;

/** The felis name of the member linked to this messaging account, if any. */
function linkedName(
  db: Database,
  connectionId: string,
  externalUserId: string,
): string | undefined {
  const row = db
    .select({
      human: user.handle,
      bot: agent.handle,
      person: member.displayName,
    })
    .from(gatewayLink)
    .innerJoin(member, eq(member.id, gatewayLink.memberId))
    .leftJoin(user, eq(user.id, member.userId))
    .leftJoin(agent, eq(agent.id, member.agentId))
    .where(
      and(
        eq(gatewayLink.connectionId, connectionId),
        eq(gatewayLink.externalUserId, externalUserId),
      ),
    )
    .get();
  return row ? (row.human ?? row.bot ?? row.person ?? undefined) : undefined;
}

/**
 * Mentions as the agent reads them: by the member the account is linked to.
 * A messaging name is chosen by its owner, so anyone could take « admin »;
 * the account id is what tells who is who (D-296).
 */
export function mentionsAsMembers(
  db: Database,
  connection: GatewayConnectionRow,
  input: { text: string; botExternalId?: string | undefined },
  locale: Locale,
): string {
  const names = new Map<string, string>();
  const nameOf = (id: string) => {
    const known = names.get(id);
    if (known !== undefined) return known;
    const name =
      id === input.botExternalId
        ? connectionAgentName(db, connection)
        : (linkedName(db, connection.id, id) ??
          translate(locale, "gateway:mentions.unlinked"));
    names.set(id, name);
    return name;
  };
  return input.text.replace(mentionToken, (_, id: string) => `@${nameOf(id)}`);
}
