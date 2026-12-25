import type { GatewayNetwork, SidebarMember } from "@felis/shared";
import { asc, eq } from "drizzle-orm";
import { readAgentFile } from "../agents/agent-store.ts";
import type { Database } from "../db/database.ts";
import {
  agent,
  gatewayConnection,
  gatewayLink,
  member,
  user,
} from "../db/schema.ts";
import { AppError } from "../errors.ts";
import { toAppearance, toAvatarUrl } from "../profile/avatar.ts";

export function sinceOf(joinedAt: Date | null) {
  return joinedAt ? { memberSince: joinedAt.toISOString() } : {};
}

/** The members of a workspace as its sidebar shows them. */
export async function memberRows(
  db: Database,
  workspaceId: string,
  reader: string,
): Promise<SidebarMember[]> {
  const rows = db
    .select({
      id: member.id,
      userId: member.userId,
      agentId: member.agentId,
      personName: member.displayName,
      userHandle: user.handle,
      userDisplayName: user.name,
      userImage: user.image,
      userBanner: user.banner,
      userAppearance: user.appearance,
      agentFilePath: agent.filePath,
      agentBanner: agent.banner,
      homeWorkspaceId: agent.workspaceId,
      ownerUserId: agent.ownerUserId,
      answersOthers: agent.answersOthers,
      worksIn: agent.worksIn,
      retiredAt: agent.retiredAt,
      joinedAt: member.joinedAt,
    })
    .from(member)
    .leftJoin(user, eq(user.id, member.userId))
    .leftJoin(agent, eq(agent.id, member.agentId))
    .where(eq(member.workspaceId, workspaceId))
    .orderBy(asc(member.id))
    .all();
  const readerUserId = rows.find((row) => row.id === reader)?.userId;
  const networks = networksOf(db, workspaceId);
  const ownerOf = (userId: string | null) => {
    const found = rows.find((row) => row.userId === userId && userId !== null);
    return found?.userHandle && found.userDisplayName
      ? {
          handle: found.userHandle,
          name: found.userDisplayName,
          memberId: found.id,
        }
      : undefined;
  };
  return Promise.all(
    rows.map(async (row) => ({
      ...(await toSidebarMember(row)),
      ...(networks.get(row.id) && { networks: networks.get(row.id) }),
      ...(row.retiredAt && { retired: true as const }),
      ...(row.ownerUserId && { personal: true as const }),
      ...(row.ownerUserId && { answersOthers: row.answersOthers ?? true }),
      ...(ownerOf(row.ownerUserId) && { owner: ownerOf(row.ownerUserId) }),
      ...(row.ownerUserId &&
        row.homeWorkspaceId !== workspaceId && {
          away: true as const,
          ...(!row.worksIn?.includes(workspaceId) && {
            toolsOff: true as const,
          }),
        }),
      ...(row.ownerUserId &&
        row.ownerUserId !== readerUserId && { theirs: true as const }),
    })),
  );
}

/** The messaging apps each member is linked through, without repeats. */
function networksOf(db: Database, workspaceId: string) {
  const found = new Map<string, GatewayNetwork[]>();
  const links = db
    .selectDistinct({
      memberId: gatewayLink.memberId,
      network: gatewayConnection.network,
    })
    .from(gatewayLink)
    .innerJoin(
      gatewayConnection,
      eq(gatewayConnection.id, gatewayLink.connectionId),
    )
    .where(eq(gatewayConnection.workspaceId, workspaceId))
    .all();
  for (const link of links) {
    found.set(link.memberId, [
      ...(found.get(link.memberId) ?? []),
      link.network,
    ]);
  }
  return found;
}

function appearanceOf(stored: unknown) {
  const appearance = toAppearance(stored);
  return appearance ? { appearance } : {};
}

async function toSidebarMember(row: {
  id: string;
  userId: string | null;
  agentId: string | null;
  personName: string | null;
  userHandle: string | null;
  userDisplayName: string | null;
  userImage: string | null;
  userBanner: string | null;
  userAppearance: unknown;
  agentFilePath: string | null;
  agentBanner: string | null;
  joinedAt: Date | null;
}): Promise<SidebarMember> {
  if (row.userId && row.userHandle && row.userDisplayName) {
    return {
      id: row.id,
      kind: "human",
      handle: row.userHandle,
      displayName: row.userDisplayName,
      avatarUrl: toAvatarUrl(row.userImage),
      bannerUrl: toAvatarUrl(row.userBanner),
      ...appearanceOf(row.userAppearance),
      ...sinceOf(row.joinedAt),
    };
  }
  if (row.agentId && row.agentFilePath) {
    const { header } = await readAgentFile(row.agentFilePath);
    return {
      id: row.id,
      kind: "agent",
      handle: header.handle,
      displayName: header.name,
      agentId: row.agentId,
      appearance: header.appearance,
      bannerUrl: toAvatarUrl(row.agentBanner),
      ...(header.title ? { title: header.title } : {}),
      ...(header.statusNote ? { statusNote: header.statusNote } : {}),
      description: header.description,
      ...(header.nascent && { nascent: true }),
      ...sinceOf(row.joinedAt),
    };
  }
  // A person without an account: no handle, so nobody @mentions them (D-296).
  if (!row.userId && !row.agentId && row.personName) {
    return {
      id: row.id,
      kind: "human",
      handle: "",
      displayName: row.personName,
      noAccount: true,
      ...sinceOf(row.joinedAt),
    };
  }
  throw new AppError("MEMBER_INVALID", "api:errors.memberWithoutIdentity");
}
