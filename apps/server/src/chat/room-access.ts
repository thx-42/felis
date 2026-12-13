import type { RoomAccess } from "@felis/shared";
import { and, eq, inArray } from "drizzle-orm";
import type { Database } from "../db/database.ts";
import { agentGroup, member } from "../db/schema.ts";
import { AppError } from "../errors.ts";
import { rightsOf } from "./access.ts";
import { listGrants, setGrants } from "./room-grants.ts";
import { actorOf, managedRoom, roomFor, type Who } from "./rooms.ts";

const roles = ["owner", "member", "agent"];

/** The room's grants, for whoever may read it. */
export function roomAccess(db: Database, who: Who, id: string): RoomAccess {
  roomFor(db, who, id);
  return { grants: listGrants(db, id) };
}

function assertSubjects(
  db: Database,
  workspaceId: string,
  grants: RoomAccess["grants"],
): void {
  const ofKind = (kind: string) =>
    grants.filter((grant) => grant.kind === kind).map((grant) => grant.id);
  const members = ofKind("member");
  const groups = ofKind("group");
  const foundMembers =
    members.length === 0
      ? []
      : db
          .select({ id: member.id })
          .from(member)
          .where(
            and(
              inArray(member.id, members),
              eq(member.workspaceId, workspaceId),
            ),
          )
          .all();
  const foundGroups =
    groups.length === 0
      ? []
      : db
          .select({ id: agentGroup.id })
          .from(agentGroup)
          .where(
            and(
              inArray(agentGroup.id, groups),
              eq(agentGroup.workspaceId, workspaceId),
            ),
          )
          .all();
  const unknownRole = ofKind("role").some((id) => !roles.includes(id));
  if (
    foundMembers.length !== new Set(members).size ||
    foundGroups.length !== new Set(groups).size ||
    unknownRole
  ) {
    throw new AppError("NOT_FOUND", "chat:errors.grantSubjectNotFound");
  }
}

/**
 * Sets who may do what in a room. Only whoever may manage it; and one never
 * takes away one's own right to manage, which nobody could give back.
 */
export function setRoomAccess(
  db: Database,
  who: Who,
  id: string,
  access: RoomAccess,
): string {
  const room = managedRoom(db, who, id);
  assertSubjects(db, room.workspaceId, access.grants);
  const actor = actorOf(db, who, room.workspaceId);
  db.transaction(() => {
    setGrants(db, id, access.grants);
    if (!rightsOf(db, room, actor.id).manage) {
      throw new AppError("INVALID_REQUEST", "chat:errors.grantsLockOut");
    }
  });
  return room.workspaceId;
}
