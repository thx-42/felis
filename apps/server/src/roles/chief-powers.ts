import { eq, isNull } from "drizzle-orm";
import type { Logger } from "pino";
import { readAgentFile, writeAgentFile } from "../agents/agent-store.ts";
import type { Database } from "../db/database.ts";
import { agent, agentGroup, member, orgPlace } from "../db/schema.ts";
import { AppError } from "../errors.ts";
import { createGroup } from "../org/org-groups.ts";
import { placeOf } from "../org/org-rows.ts";
import { setPlace } from "../org/org-store.ts";

type Chief = { id: string; workspaceId: string; name: string };

/**
 * The team a chief leads; one made of those who answered to it, when it led
 * none: what a human let it do is now a team's to hold.
 */
function teamOfChief(db: Database, chief: Chief): string | undefined {
  const led = db
    .select({ id: agentGroup.id })
    .from(agentGroup)
    .where(eq(agentGroup.chiefMemberId, chief.id))
    .get()?.id;
  if (led) return led;
  const reports = db
    .select({ id: orgPlace.memberId, groupId: orgPlace.groupId })
    .from(orgPlace)
    .where(eq(orgPlace.reportsToMemberId, chief.id))
    .all()
    .filter((row) => row.groupId === null);
  const seat = placeOf(db, chief.id);
  if (seat?.groupId || reports.length === 0) return undefined;
  const team = createGroup(db, chief.workspaceId, {
    name: chief.name.slice(0, 40),
    color: "blue",
  });
  setPlace(db, chief.workspaceId, chief.id, {
    reportsTo: seat?.reportsToMemberId ?? null,
    groupId: team.id,
  });
  for (const { id } of reports) {
    setPlace(db, chief.workspaceId, id, {
      reportsTo: chief.id,
      groupId: team.id,
    });
  }
  return team.id;
}

/**
 * Moves each chief's powers, written in its file, to the team it leads, then
 * takes them out of the file: once, at start-up (D-244).
 */
export async function moveChiefPowersToTeams(
  db: Database,
  logger: Logger,
): Promise<void> {
  const rows = db.select().from(agent).where(isNull(agent.retiredAt)).all();
  for (const row of rows) {
    const file = await readAgentFile(row.filePath);
    const { manageReports, ...header } = file.header;
    if (!manageReports) continue;
    const seat = db
      .select({ id: member.id, workspaceId: member.workspaceId })
      .from(member)
      .where(eq(member.agentId, row.id))
      .all()
      .find((one) => one.workspaceId === row.workspaceId);
    try {
      const teamId = seat && teamOfChief(db, { ...seat, name: header.name });
      const { approve } = manageReports;
      const power = (asks: boolean) => (asks ? "ask" : "alone");
      if (teamId) {
        db.update(agentGroup)
          .set({
            chiefCreates: power(approve.create),
            chiefUpdates: power(approve.update),
            chiefDeletes: power(approve.delete),
          })
          .where(eq(agentGroup.id, teamId))
          .run();
      } else logger.warn({ agent: row.handle }, "Chief powers without a team");
    } catch (error) {
      if (!(error instanceof AppError)) throw error;
      logger.warn({ err: error, agent: row.handle }, "Chief powers not kept");
    }
    await writeAgentFile(row.filePath, { ...file, header });
  }
}
