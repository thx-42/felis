import {
  isOwner,
  type RoomGrant,
  type RoomSettings,
  rightsInRoom,
  roomSettingsSchema,
  usualRights,
  z,
} from "@felis/shared";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { useSidebarMutation } from "../app-views/room-api.ts";
import { api, apiVoid } from "../lib/api.ts";
import type { People } from "./queries.ts";

export const roomSections = [
  "general",
  "principal",
  "access",
  "permissions",
] as const;
export type RoomSection = (typeof roomSections)[number];

export const roomSettingsSearchSchema = z.object({
  section: z.enum(roomSections).optional().catch(undefined),
});

const path = (roomId: string) =>
  `/api/rooms/${encodeURIComponent(roomId)}/settings`;
const key = (roomId: string) => ["room-settings", roomId];

export const useRoomSettings = (roomId: string) =>
  useQuery({
    queryKey: key(roomId),
    queryFn: () => api(path(roomId), roomSettingsSchema),
    // Read again on each visit: the menus move and rename rooms too.
    staleTime: 0,
    gcTime: 0,
    refetchOnWindowFocus: false,
  });

/** The agent that answers as things stand: the one chosen, or the team's chief. */
export function answererOf(
  { book }: Pick<People, "book">,
  principal: RoomSettings["principal"],
): string | undefined {
  if (principal === null) return undefined;
  if (principal.kind === "agent") return principal.id;
  const team = book.roles.find((role) => role.id === principal.id);
  return team?.chiefMemberId ?? undefined;
}

export type Problem = "nameless" | "answererMute" | undefined;

/** What the server would refuse, said before saving. */
export function problemOf(people: People, room: RoomSettings): Problem {
  if (room.name.trim() === "") return "nameless";
  if (room.principal === null) return undefined;
  const answers = answererOf(people, room.principal);
  const writes =
    answers !== undefined && rightsInRoom(people.book, room, answers).write;
  return writes ? undefined : "answererMute";
}

/** The room closed to all but whoever closes it and the agent that answers. */
export function closedEntry(
  { book, self }: Pick<People, "book" | "self">,
  principal: RoomSettings["principal"],
): NonNullable<RoomSettings["entry"]> {
  return {
    memberIds: [
      ...(isOwner(book, self) ? [] : [self]),
      ...(principal?.kind === "agent" ? [principal.id] : []),
    ],
    roleIds: principal?.kind === "team" ? [principal.id] : [],
  };
}

type Subject = Pick<RoomGrant, "kind" | "id">;

export const sameSubject = (a: Subject, b: Subject) =>
  a.kind === b.kind && a.id === b.id;

/** The grants with one right of one subject set; its row is made if needed. */
export function withRight(
  grants: readonly RoomGrant[],
  subject: Subject,
  change: Partial<RoomGrant>,
): RoomGrant[] {
  const found = grants.some((grant) => sameSubject(grant, subject));
  return found
    ? grants.map((grant) =>
        sameSubject(grant, subject) ? { ...grant, ...change } : grant,
      )
    : [...grants, { ...subject, ...usualRights, ...change }];
}

/** The page being changed, its tabs together, saved at once. */
export function useRoomDraft(
  workspaceId: string,
  roomId: string,
  stored: RoomSettings,
) {
  const queryClient = useQueryClient();
  const [saved, setSaved] = useState(stored);
  const [room, setRoom] = useState(stored);
  const save = useSidebarMutation<RoomSettings>(workspaceId, (sent) => {
    const kept = { ...sent, name: sent.name.trim() };
    setSaved(kept);
    // What was typed while it was being saved stays, still to save.
    setRoom((now) => (now === sent ? kept : now));
    queryClient.setQueryData(key(roomId), kept);
  });
  return {
    saved,
    room,
    set: (change: Partial<RoomSettings>) =>
      setRoom((now) => ({ ...now, ...change })),
    dirty: JSON.stringify(saved) !== JSON.stringify(room),
    reset: () => {
      save.reset();
      setRoom(saved);
    },
    saving: save.isPending,
    error: save.error?.message,
    save: () =>
      save.mutate(async () => {
        await apiVoid(path(roomId), {
          method: "PUT",
          body: roomSettingsSchema.parse(room),
        });
        return room;
      }),
  };
}

export type RoomPageProps = {
  workspaceId: string;
  people: People;
  room: RoomSettings;
  set: (change: Partial<RoomSettings>) => void;
};
