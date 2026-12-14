import type { Locale, Org } from "@felis/shared";
import { and, eq, isNull, or } from "drizzle-orm";
import type { Database } from "../db/database.ts";
import { agent, handle, member } from "../db/schema.ts";
import { translate } from "../i18n/i18n.ts";
import { reachOf, readOrg } from "../org/org-store.ts";
import { readRoleBook } from "../roles/role-book.ts";
import { readSeatFile } from "./seat.ts";

/** Every member's handle in the workspace, humans and agents. */
function handles(db: Database, workspaceId: string): Map<string, string> {
  const rows = db
    .select({ id: member.id, handle: handle.handle })
    .from(member)
    .innerJoin(
      handle,
      or(eq(handle.agentId, member.agentId), eq(handle.userId, member.userId)),
    )
    .where(eq(member.workspaceId, workspaceId))
    .all();
  return new Map(rows.map((row) => [row.id, row.handle]));
}

type Places = {
  org: Org;
  names: Map<string, string>;
  locale: Locale;
};

/** « reports to @x », « group Y », « chief of group Y », as one tail. */
function placeOf({ org, names, locale }: Places, memberId: string): string {
  const place = org.places.find((entry) => entry.memberId === memberId);
  const group = org.groups.find((entry) => entry.id === place?.groupId);
  const boss = place?.reportsTo ? names.get(place.reportsTo) : undefined;
  return [
    boss && translate(locale, "runs:prompt.roster.reportsTo", { handle: boss }),
    group &&
      translate(
        locale,
        group.chiefMemberId === memberId
          ? "runs:prompt.roster.chiefOf"
          : "runs:prompt.roster.inGroup",
        { group: group.name },
      ),
  ]
    .filter(Boolean)
    .join("");
}

/** Its own place: its chief, its group, whom it may reach (D-131). */
function ownPlace(
  db: Database,
  places: Places,
  self: { memberId: string; directLine: string | undefined },
): string[] {
  const { org, names, locale } = places;
  const place = org.places.find((entry) => entry.memberId === self.memberId);
  const group = org.groups.find((entry) => entry.id === place?.groupId);
  const boss = place?.reportsTo ? names.get(place.reportsTo) : undefined;
  const chief = group?.chiefMemberId
    ? names.get(group.chiefMemberId)
    : undefined;
  const reach = reachOf(db, self.memberId);
  const lines = [
    boss && translate(locale, "runs:prompt.roster.yourBoss", { handle: boss }),
    group &&
      (group.chiefMemberId === self.memberId
        ? translate(locale, "runs:prompt.roster.youLead", { group: group.name })
        : chief &&
          translate(locale, "runs:prompt.roster.yourGroup", {
            group: group.name,
            handle: chief,
          })),
    reach &&
      translate(locale, "runs:prompt.roster.reach", {
        handles: reach
          .flatMap((id) => names.get(id) ?? [])
          .map((h) => `@${h}`)
          .join(", "),
      }),
    self.directLine &&
      translate(locale, "runs:prompt.roster.directLine", {
        handle: self.directLine,
      }),
  ];
  return lines.filter((line): line is string => Boolean(line));
}

/** The roles, the highest first, with who holds each (D-244). */
function rolesLine(db: Database, workspaceId: string, places: Places) {
  const { roles } = readRoleBook(db, workspaceId);
  if (roles.every((role) => role.team)) return undefined;
  const list = roles.map((role) => {
    const held = role.memberIds.flatMap((id) => places.names.get(id) ?? []);
    return held.length > 0
      ? `${role.name} (${held.map((one) => `@${one}`).join(", ")})`
      : role.name;
  });
  return translate(places.locale, "runs:prompt.roster.roles", {
    roles: list.join(" > "),
  });
}

/**
 * The workspace's agents as one agent should know them: who they are, what
 * they do, where they stand, and its own place among them (D-082, D-131).
 */
export async function rosterNote(
  db: Database,
  input: { workspaceId: string; agentMemberId: string },
  locale: Locale,
): Promise<string> {
  const rows = db
    .select({ id: member.id })
    .from(member)
    .innerJoin(agent, eq(agent.id, member.agentId))
    .where(
      and(eq(member.workspaceId, input.workspaceId), isNull(agent.retiredAt)),
    )
    .all();
  const files = await Promise.all(
    rows.map(async (row) => ({
      id: row.id,
      ...(await readSeatFile(db, row.id)),
    })),
  );
  const places: Places = {
    org: readOrg(db, input.workspaceId),
    names: handles(db, input.workspaceId),
    locale,
  };
  const self = files.find((file) => file.id === input.agentMemberId)?.header;
  const lines = files
    .filter((file) => file.id !== input.agentMemberId)
    .map(({ id, header }) =>
      translate(locale, "runs:prompt.roster.agent", {
        handle: header.handle,
        name: header.name,
        description: header.description || "—",
        boss: placeOf(places, id),
      }),
    );
  const place = ownPlace(db, places, {
    memberId: input.agentMemberId,
    directLine: self?.directLine,
  });
  const roles = rolesLine(db, input.workspaceId, places);
  if (lines.length === 0 && place.length === 0) return "";
  return [
    ...(lines.length > 0
      ? [
          translate(locale, "runs:prompt.roster.intro"),
          ...lines,
          translate(locale, "runs:prompt.roster.manners"),
        ]
      : []),
    ...place,
    ...(roles ? [roles] : []),
  ].join("\n");
}
