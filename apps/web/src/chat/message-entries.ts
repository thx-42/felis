import type { Message } from "@felis/shared";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useContext } from "react";
import { useTranslation } from "react-i18next";
import {
  deleteMessage,
  redoReply,
  rememberMessage,
  taskFromMessage,
  useEnterThread,
} from "../app-views/branch-api.ts";
import type { MenuEntry } from "../app-views/menu.tsx";
import type { IconName } from "../kit/icon.tsx";
import type { useReadAloud } from "../voice/use-read-aloud.ts";
import type { Place } from "./message-actions.tsx";
import { ReplyContext } from "./reply.tsx";

export function useMessageActions(place: Place, messageId: string) {
  const queryClient = useQueryClient();
  const enter = useEnterThread(place.workspaceId);
  const branch = useMutation({
    mutationFn: async (create: () => Promise<{ id: string }>) =>
      enter((await create()).id),
  });
  const removal = useMutation({
    mutationFn: deleteMessage,
    onSuccess: () =>
      queryClient.invalidateQueries({ queryKey: ["thread", place.threadId] }),
  });
  const redo = useMutation({
    mutationFn: redoReply,
    onSuccess: () =>
      queryClient.invalidateQueries({ queryKey: ["thread", place.threadId] }),
  });
  const keep = useMutation({
    mutationFn: async (as: "task" | "remember") => {
      await (as === "task" ? taskFromMessage : rememberMessage)(messageId);
      return as;
    },
    onSuccess: (as) =>
      Promise.all(
        (as === "task" ? ["board", "card-index"] : ["memories"]).map((key) =>
          queryClient.invalidateQueries({ queryKey: [key] }),
        ),
      ),
  });
  return { branch, removal, redo, keep };
}

/** What the reader may do with a message. */
export function useEntries(
  place: Place,
  message: Message,
  aloud: ReturnType<typeof useReadAloud>,
  on: Record<
    "edit" | "fork" | "remove" | "redo" | "task" | "remember",
    () => void
  >,
): MenuEntry[] {
  const { t } = useTranslation("chat");
  const replying = useContext(ReplyContext);
  const own = message.authorMemberId === place.selfMemberId;
  const writes = own && place.rights.write;
  const text = message.bodyMd;
  const redoable =
    !own &&
    place.rights.write &&
    message.runId !== null &&
    message.runId === place.lastRunId;
  const entry = (
    name:
      | "reply"
      | "edit"
      | "fork"
      | "copy"
      | "delete"
      | "redo"
      | "task"
      | "remember",
    icon: IconName,
    onSelect: () => void,
  ) => ({ label: t(`messageActions.${name}`), icon, onSelect });
  const entries: (MenuEntry | false)[] = [
    replying !== undefined &&
      entry("reply", "msg", () => replying.onReply(message)),
    aloud !== undefined && {
      label: aloud.label,
      icon: "mic",
      onSelect: aloud.toggle,
    },
    text !== "" &&
      entry("copy", "note", () => void navigator.clipboard.writeText(text)),
    writes && entry("edit", "pen", on.edit),
    redoable && entry("redo", "back", on.redo),
    writes && entry("fork", "art", on.fork),
    text !== "" && entry("task", "list", on.task),
    text !== "" && entry("remember", "tack", on.remember),
    (own || place.rights.moderate) && {
      ...entry("delete", "trash", on.remove),
      danger: true,
    },
  ];
  return entries.filter((one) => one !== false);
}
