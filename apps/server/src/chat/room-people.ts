import type { SidebarRoom } from "@felis/shared";
import { eq } from "drizzle-orm";
import type { Database } from "../db/database.ts";
import { type channel, member } from "../db/schema.ts";
import { rightsOf } from "./access.ts";
import { listGrants } from "./room-grants.ts";

/** Who sees the room and writes in it, and what its reader may do (D-230). */
export function roomPeople(
  db: Database,
  room: typeof channel.$inferSelect,
  readerId: string,
): Pick<SidebarRoom, "readerIds" | "writerIds" | "mayWrite" | "mayManage"> {
  const { write, manage } = rightsOf(db, room, readerId);
  const mine = { mayWrite: write, mayManage: manage };
  const open = !room.restricted && listGrants(db, room.id).length === 0;
  if (open) return { ...mine, readerIds: null, writerIds: null };
  const people = db
    .select({ id: member.id })
    .from(member)
    .where(eq(member.workspaceId, room.workspaceId))
    .all()
    .map(({ id }) => ({ id, rights: rightsOf(db, room, id) }));
  const having = (right: "view" | "write") =>
    people.filter(({ rights }) => rights[right]).map(({ id }) => id);
  return { ...mine, readerIds: having("view"), writerIds: having("write") };
}
