import { type Locale, roomNameSchema } from "@felis/shared";
import { and, asc, eq } from "drizzle-orm";
import { z } from "zod";
import { groupOf, memberOf } from "../board/board-tool-people.ts";
import type { Database } from "../db/database.ts";
import { channel, roomCategory } from "../db/schema.ts";
import { AppError } from "../errors.ts";
import { perLocale, type TextKey, translate } from "../i18n/i18n.ts";
import { workspaceLocale } from "../i18n/workspace-locale.ts";
import { type AgentAction, authorize } from "../permissions/authorize.ts";
import { rightsOf } from "./access.ts";
import { setRoomAccess } from "./room-access.ts";
import { setGrants } from "./room-grants.ts";
import { isRoom } from "./room-kind.ts";
import { createRoom, editRoom, moveRoom } from "./rooms.ts";

export const roomToolNames = [
  "list_rooms",
  "create_room",
  "update_room",
  "move_room",
  "set_room_access",
];

type Where = { db: Database; workspaceId: string; agentMemberId: string };
type Answer = { text: string; failed: boolean };
type Ready = Where & { locale: Locale };

const actions: Record<string, AgentAction> = {
  list_rooms: "room.read",
  create_room: "room.write",
  update_room: "room.write",
  move_room: "room.write",
  set_room_access: "room.write",
};

const text = (locale: Locale, key: string) =>
  translate(locale, `runs:tools.${key}` as TextKey);

function inputs(locale: Locale) {
  const ref = z
    .string()
    .trim()
    .min(1)
    .max(100)
    .describe(text(locale, "roomRef"));
  const category = z
    .string()
    .trim()
    .max(100)
    .nullable()
    .describe(text(locale, "roomCategory"));
  const handle = z.string().trim().min(1).max(64);
  const grant = z.object({
    who: z.string().trim().min(1).max(100).describe(text(locale, "roomWho")),
    view: z.boolean(),
    write: z.boolean(),
    upload: z.boolean(),
    manage: z.boolean(),
  });
  return {
    list_rooms: z.object({}),
    create_room: z.object({
      name: roomNameSchema,
      category: category.optional(),
      principal: handle.optional(),
    }),
    update_room: z.object({
      room: ref,
      name: roomNameSchema.optional(),
      description: z.string().max(300).optional(),
      principal: handle.optional(),
    }),
    move_room: z.object({
      room: ref,
      category,
      before: z.string().trim().max(100).nullable().optional(),
    }),
    set_room_access: z.object({
      room: ref,
      grants: z.array(grant).max(100).describe(text(locale, "roomGrants")),
    }),
  };
}

const specs = perLocale((locale: Locale) => {
  const schema = inputs(locale);
  const keys = {
    list_rooms: "roomList",
    create_room: "roomCreate",
    update_room: "roomUpdate",
    move_room: "roomMove",
    set_room_access: "roomAccessTool",
  } as const;
  return Object.fromEntries(
    Object.entries(keys).map(([name, key]) => [
      name,
      {
        description: text(locale, key),
        inputSchema: schema[name as keyof typeof schema],
      },
    ]),
  ) as Record<string, { description: string; inputSchema: z.ZodType }>;
});

export function roomToolSpecs(locale: Locale) {
  return specs[locale];
}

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

/** "@handle", "group:name" or "role:agent", as the subject of a grant. */
function subjectOf(where: Ready, who: string) {
  if (who.startsWith("role:")) {
    return { kind: "role" as const, id: who.slice(5).trim() };
  }
  if (who.startsWith("group:")) {
    return { kind: "group" as const, id: groupOf(where, who.slice(6)).id };
  }
  return { kind: "member" as const, id: memberOf(where, who).id };
}

const everything = { view: true, write: true, upload: true, manage: true };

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
  input: z.infer<ReturnType<typeof inputs>["create_room"]>,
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
  // The maker keeps the room it made.
  setGrants(db, created.id, [
    { kind: "member", id: where.agentMemberId, ...everything },
  ]);
  return translate(locale, "runs:model.rooms.created", {
    name: input.name,
    id: created.id,
  });
}

function update(
  where: Ready,
  input: z.infer<ReturnType<typeof inputs>["update_room"]>,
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
  input: z.infer<ReturnType<typeof inputs>["move_room"]>,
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
  input: z.infer<ReturnType<typeof inputs>["set_room_access"]>,
) {
  const room = roomOf(where, input.room);
  const grants = input.grants.map(({ who, ...rights }) => ({
    ...subjectOf(where, who),
    ...rights,
  }));
  setRoomAccess(where.db, { memberId: where.agentMemberId }, room.id, {
    grants,
  });
  return translate(where.locale, "runs:model.rooms.accessSet", {
    name: room.name ?? "",
  });
}

function run(where: Ready, name: string, raw: unknown): string {
  const schema = inputs(where.locale);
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
