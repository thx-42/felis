import type { MemberStatus } from "@felis/shared";
import { and, eq, inArray, isNotNull, isNull } from "drizzle-orm";
import { readableAgentFile } from "../agents/agent-store.ts";
import type { Computers } from "../computers/service.ts";
import type { Database } from "../db/database.ts";
import { agent, member, provider, run } from "../db/schema.ts";
import type { Presence } from "./presence.ts";

type Deps = {
  db: Database;
  presence: Presence;
  computers?: Computers | undefined;
  reviewing?: (() => ReadonlySet<string>) | undefined;
};

/** What an agent is doing, most telling first. */
function activity(
  deps: Deps,
  workspaceId: string,
  memberId: string,
  runs: ReadonlySet<string>,
): MemberStatus {
  const leases = deps.computers?.leases;
  const waits =
    runs.has(`${memberId} waiting`) ||
    (leases?.lineOf(workspaceId).includes(memberId) ?? false);
  if (waits) return "waiting";
  if (deps.reviewing?.().has(memberId)) return "reviewing";
  if (leases?.heldBy(memberId) !== undefined) return "computing";
  return runs.has(`${memberId} running`) ? "working" : "online";
}

/** The runs going on or paused, as "member status". */
function openRuns(db: Database, memberIds: string[]): Set<string> {
  const rows = db
    .selectDistinct({ id: run.agentMemberId, status: run.status })
    .from(run)
    .where(
      and(
        inArray(run.agentMemberId, memberIds),
        inArray(run.status, ["running", "waiting"]),
      ),
    )
    .all();
  return new Set(rows.map((row) => `${row.id} ${row.status}`));
}

/** The status of every member of a workspace, humans and agents. */
export async function workspaceStatuses(
  deps: Deps,
  workspaceId: string,
): Promise<Record<string, MemberStatus>> {
  const { db } = deps;
  const rows = db
    .select({
      id: member.id,
      userId: member.userId,
      path: agent.filePath,
      home: agent.workspaceId,
    })
    .from(member)
    .leftJoin(agent, and(eq(agent.id, member.agentId), isNull(agent.retiredAt)))
    .where(eq(member.workspaceId, workspaceId))
    .all();
  // A visitor thinks with a provider of its home.
  const providers = new Set(
    db
      .select({ workspaceId: provider.workspaceId, name: provider.name })
      .from(provider)
      .all()
      .map((row) => `${row.workspaceId} ${row.name}`),
  );
  const runs = openRuns(
    db,
    rows.map((row) => row.id),
  );
  const entries = await Promise.all(
    rows.map(async (row): Promise<[string, MemberStatus]> => {
      if (row.userId) return [row.id, deps.presence.status(row.userId)];
      if (!row.path) return [row.id, "offline"];
      const file = await readableAgentFile(row.path);
      // Without its file or its model, it cannot answer whatever is asked of it.
      if (!file || !providers.has(`${row.home} ${file.header.provider}`)) {
        return [row.id, "offline"];
      }
      const { statusShown = "auto" } = file.header;
      return [
        row.id,
        statusShown === "auto"
          ? activity(deps, workspaceId, row.id, runs)
          : statusShown,
      ];
    }),
  );
  return Object.fromEntries(entries);
}

/** The status of every agent the user can reach, by agent id. */
export async function agentStatuses(
  deps: Deps,
  userId: string,
): Promise<Record<string, MemberStatus>> {
  const workspaces = deps.db
    .select({ id: member.workspaceId })
    .from(member)
    .where(eq(member.userId, userId))
    .all();
  const entries = await Promise.all(
    workspaces.map(async ({ id }) => {
      const statuses = await workspaceStatuses(deps, id);
      return deps.db
        .select({ id: member.id, agentId: member.agentId })
        .from(member)
        .where(and(eq(member.workspaceId, id), isNotNull(member.agentId)))
        .all()
        .map((row) => [row.agentId, statuses[row.id] ?? "offline"]);
    }),
  );
  return Object.fromEntries(entries.flat());
}
