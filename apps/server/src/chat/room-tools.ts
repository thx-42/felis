import type { Locale } from "@felis/shared";
import { and, asc, eq } from "drizzle-orm";
import { z } from "zod";
import { memberOf } from "../board/board-tool-people.ts";
import type { Database } from "../db/database.ts";
import { channel, roomCategory } from "../db/schema.ts";
import { AppError } from "../errors.ts";
import { translate } from "../i18n/i18n.ts";
import { workspaceLocale } from "../i18n/workspace-locale.ts";
import { type AgentAction, authorize } from "../permissions/authorize.ts";
import { readRoleBook } from "../roles/role-book.ts";
import { planningIn } from "../runs/plan.ts";
import { rightsOf } from "./access.ts";
import { isRoom } from "./room-kind.ts";
import { setRoomAccess } from "./room-settings.ts";
import { roomInputs } from "./room-tool-specs.ts";
import { createRoom, editRoom, moveRoom } from "./rooms.ts";

export const roomToolNames = [
  "list_rooms",
  "create_room",
  "update_room",
  "move_room",
  "set_room_access",
];

type Where = {
  db: Database;
  workspaceId: string;
  agentMemberId: string;
  threadId?: string | undefined;
};
type Answer = { text: string; failed: boolean };
type Ready = Where & { locale: Locale };

const actions: Record<string, AgentAction> = {
  list_rooms: "room.read",
  create_room: "room.write",
  update_room: "room.write",
  move_room: "room.write",
  set_room_access: "room.write",
};

function roomOf(where: Where, ref: string) {
  const rooms = where.db
    .select()
    .from(channel)
    .where(and(eq(channel.workspaceId, where.workspaceId), isRoom()))
    .all();
  const found =
    rooms.find((room) => room.id === ref) ??
    rooms.find((room) => room.name?.toLowerCase() === ref.toLowerCase());
  if (!found) throw new AppError("NOT_FOUND", "chat:errors.roomNotFound");
  return found;
}

function categoryOf(where: Where, ref: string | null | undefined) {
  if (ref === null || ref === undefined || ref === "") return null;
  const found = where.db
    .select()
    .from(roomCategory)
    .where(eq(roomCategory.workspaceId, where.workspaceId))
    .all()
    .find(
      (row) => row.id === ref || row.name.toLowerCase() === ref.toLowerCase(),
    );
  if (!found) throw new AppError("NOT_FOUND", "runs:model.rooms.noCategory");
  return found.id;
}

function principalOf(where: Ready, handle: string | undefined): string {
  return handle === undefined
    ? where.agentMemberId
    : memberOf(where, handle).id;
}

const everyones: Record<string, string> = {
  everyone: "everyone",
  humans: "member",
  agents: "agent",
};

function roleNamed({ db, workspaceId }: Ready, name: string): string {
  const wanted = name.trim().toLowerCase();
  const found = readRoleBook(db, workspaceId).roles.find(
    (role) => role.name.toLowerCase() === wanted,
  );
  if (!found) throw new AppError("NOT_FOUND", "api:errors.roleUnknown");
  return found.id;
}

/** "@handle", "role:name", "everyone", "humans" or "agents". */
function subjectOf(where: Ready, who: string) {
  const all = everyones[who.toLowerCase()];
  if (all) return { kind: "role" as const, id: all };
  if (who.startsWith("role:")) {
    return { kind: "group" as const, id: roleNamed(where, who.slice(5)) };
  }
  return { kind: "member" as const, id: memberOf(where, who).id };
}

/** Who enters a private room; everyone named at once opens it. */
function entryOf(where: Ready, enter: string[] | null) {
  if (enter === null) return null;
  const subjects = enter.map((who) => subjectOf(where, who));
  if (subjects.some((one) => one.kind === "role")) {
    throw new AppError("INVALID_REQUEST", "chat:errors.grantSubjectNotFound");
  }
  const ids = (kind: "member" | "group") =>
    subjects.filter((one) => one.kind === kind).map((one) => one.id);
  return { memberIds: ids("member"), roleIds: ids("group") };
}

function list(where: Ready): string {
  const rooms = where.db
    .select()
    .from(channel)
    .where(and(eq(channel.workspaceId, where.workspaceId), isRoom()))
    .orderBy(asc(channel.position))
    .all()
    .map((room) => ({
      id: room.id,
      name: room.name ?? "",
      you: rightsOf(where.db, room, where.agentMemberId),
    }))
    .filter((room) => room.you.view);
  return JSON.stringify(rooms);
}

function create(
  where: Ready,
  input: z.infer<ReturnType<typeof roomInputs>["create_room"]>,
) {
  const { db, workspaceId, locale } = where;
  const created = createRoom(
    db,
    { memberId: where.agentMemberId },
    workspaceId,
    {
      name: input.name,
      categoryId: categoryOf(where, input.category),
      principalAgentMemberId: principalOf(where, input.principal),
    },
  );
  return translate(locale, "runs:model.rooms.created", {
    name: input.name,
    id: created.id,
  });
}

function update(
  where: Ready,
  input: z.infer<ReturnType<typeof roomInputs>["update_room"]>,
) {
  const room = roomOf(where, input.room);
  editRoom(where.db, { memberId: where.agentMemberId }, room.id, {
    name: input.name ?? room.name ?? "",
    ...(input.description !== undefined && { description: input.description }),
    ...(input.principal !== undefined && {
      principalAgentMemberId: principalOf(where, input.principal),
    }),
  });
  return translate(where.locale, "runs:model.rooms.updated", {
    name: input.name ?? room.name ?? "",
  });
}

function move(
  where: Ready,
  input: z.infer<ReturnType<typeof roomInputs>["move_room"]>,
) {
  const room = roomOf(where, input.room);
  moveRoom(where.db, { memberId: where.agentMemberId }, room.id, {
    categoryId: categoryOf(where, input.category),
    beforeId: input.before ? roomOf(where, input.before).id : null,
  });
  return translate(where.locale, "runs:model.rooms.moved", {
    name: room.name ?? "",
  });
}

function access(
  where: Ready,
  input: z.infer<ReturnType<typeof roomInputs>["set_room_access"]>,
) {
  const room = roomOf(where, input.room);
  const grants = input.grants.map(({ who, ...rights }) => ({
    ...subjectOf(where, who),
    ...rights,
  }));
  setRoomAccess(where.db, { memberId: where.agentMemberId }, room.id, {
    entry: entryOf(where, input.enter),
    grants,
  });
  return translate(where.locale, "runs:model.rooms.accessSet", {
    name: room.name ?? "",
  });
}

function run(where: Ready, name: string, raw: unknown): string {
  const schema = roomInputs(where.locale);
  if (name === "list_rooms") return list(where);
  if (name === "create_room")
    return create(where, schema.create_room.parse(raw));
  if (name === "update_room")
    return update(where, schema.update_room.parse(raw));
  if (name === "move_room") return move(where, schema.move_room.parse(raw));
  return access(where, schema.set_room_access.parse(raw));
}

/** The five tools on rooms: each acts as the agent, with the agent's rights. */
export function roomTool(where: Where, name: string, input: unknown): Answer {
  const locale = workspaceLocale(where.db, where.workspaceId);
  const refused = {
    text: translate(locale, "runs:model.refusedByRule"),
    failed: true,
  };
  const action = actions[name];
  if (!action) return refused;
  const verdict = authorize({
    actorMemberId: where.agentMemberId,
    targetMemberId: where.agentMemberId,
    action,
    planning: planningIn(where.db, where.threadId),
  });
  if (verdict !== "allow") return refused;
  try {
    return { text: run({ ...where, locale }, name, input), failed: false };
  } catch (error) {
    if (error instanceof z.ZodError) {
      const issues = z.prettifyError(error);
      return {
        text: translate(locale, "runs:model.rooms.invalid", { issues }),
        failed: true,
      };
    }
    if (!(error instanceof AppError)) throw error;
    return { text: error.messageIn(locale), failed: true };
  }
}
