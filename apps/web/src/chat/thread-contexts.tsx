import type { SidebarMember, ThreadState, Upload } from "@felis/shared";
import { type ReactNode, useMemo } from "react";
import { FilesContext } from "./attachments.tsx";
import {
  MessageActionsContext,
  type ThreadRights,
} from "./message-actions.tsx";
import { ReplyContext } from "./reply.tsx";

/** What the messages may reach: files, their menu, the reply being written. */
export function ThreadContexts({
  files,
  state,
  workspaceId,
  threadId,
  members,
  menus,
  rights,
  onReply,
  children,
}: {
  files: readonly Upload[] | undefined;
  state: ThreadState | undefined;
  workspaceId: string;
  threadId: string;
  members: readonly SidebarMember[];
  /** Whether messages have a menu: nothing may stay of a temporary thread. */
  menus: { actions: boolean; reply: boolean };
  rights: ThreadRights;
  onReply: ReplyContextValue["onReply"];
  children: ReactNode;
}) {
  const filesById = useMemo(
    () => new Map((files ?? []).map((file) => [file.id, file])),
    [files],
  );
  const actions =
    menus.actions && state !== undefined
      ? {
          workspaceId,
          threadId,
          selfMemberId: state.selfMemberId,
          rights,
          lastRunId: state.messages.at(-1)?.runId ?? undefined,
        }
      : undefined;
  const reply =
    menus.reply && rights.write && state !== undefined
      ? { onReply, messages: state.messages, members }
      : undefined;
  return (
    <FilesContext.Provider value={filesById}>
      <MessageActionsContext.Provider value={actions}>
        <ReplyContext.Provider value={reply}>{children}</ReplyContext.Provider>
      </MessageActionsContext.Provider>
    </FilesContext.Provider>
  );
}

type ReplyContextValue = NonNullable<React.ContextType<typeof ReplyContext>>;
