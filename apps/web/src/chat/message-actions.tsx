import type { Message } from "@felis/shared";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import {
  createContext,
  type MouseEvent,
  type ReactNode,
  useContext,
  useState,
} from "react";
import { useTranslation } from "react-i18next";
import {
  deleteMessage,
  forkMessage,
  useEnterThread,
} from "../app-views/branch-api.ts";
import { FormDialog } from "../app-views/form-dialog.tsx";
import {
  ButtonMenu,
  type MenuEntry,
  RightClickMenu,
} from "../app-views/menu.tsx";
import { onPhone } from "../kit/device.ts";
import { Icon, type IconName } from "../kit/icon.tsx";
import { isComposing } from "../lib/composing.ts";
import { Button } from "../ui/button.tsx";
import { SpeakButton } from "../voice/speak-button.tsx";
import { useReadAloud } from "../voice/use-read-aloud.ts";
import { timeOf } from "./message-frame.tsx";
import { MessageSheet } from "./message-sheet.tsx";
import { ReplyContext } from "./reply.tsx";

/** In this conversation: writing, and removing what others wrote. */
export type ThreadRights = { write: boolean; moderate: boolean };
export const allRights: ThreadRights = { write: true, moderate: true };

/** Where the messages are read; without it they have no menu. */
export const MessageActionsContext = createContext<
  | {
      workspaceId: string;
      threadId: string;
      selfMemberId: string;
      rights: ThreadRights;
    }
  | undefined
>(undefined);

/** What a message is drawn with, besides its own words. */
export type MessageParts = {
  /** In place of its text while it is rewritten. */
  editor: ReactNode;
  /** Beside it: when it was said, and what can be done with it. */
  tools: ReactNode;
  /** A tap on a phone opens the same. */
  onTap: ((event: MouseEvent) => void) | undefined;
};

type Place = NonNullable<React.ContextType<typeof MessageActionsContext>>;

const dotsClass = "m-ig";

/** A link, a field or selected text: the pointer means it, not the message. */
function onNative(event: MouseEvent): boolean {
  const [target] = event.nativeEvent.composedPath();
  const native =
    target instanceof Element &&
    target.closest("input, textarea, select, a, button, img, video") !== null;
  return native || window.getSelection()?.isCollapsed === false;
}

function keepNativeMenu(event: MouseEvent): void {
  if (onNative(event)) event.stopPropagation();
}

/** The message rewritten in place; sending it forks the conversation. */
function Editor({
  message,
  pending,
  onSend,
  onCancel,
}: {
  message: Message;
  pending: boolean;
  onSend: (bodyMd: string) => void;
  onCancel: () => void;
}) {
  const { t } = useTranslation("chat");
  const [body, setBody] = useState(message.bodyMd);
  return (
    <form
      className="m-medit"
      onSubmit={(event) => {
        event.preventDefault();
        if (body.trim() !== "" && !pending) onSend(body);
      }}
    >
      <textarea
        aria-label={t("messageActions.editLabel")}
        value={body}
        rows={3}
        onChange={(event) => setBody(event.target.value)}
        onKeyDown={(event) => {
          if (isComposing(event)) return;
          if (event.key === "Escape") onCancel();
          if (event.key === "Enter" && !event.shiftKey) {
            event.preventDefault();
            event.currentTarget.form?.requestSubmit();
          }
        }}
        className="textarea min-h-0"
      />
      <p className="text-xs text-ink-3">{t("messageActions.editHint")}</p>
      <div className="flex justify-end gap-2">
        <Button variant="secondary" onClick={onCancel}>
          {t("messageActions.cancel")}
        </Button>
        <Button type="submit" disabled={pending || body.trim() === ""}>
          {t("messageActions.sendInThread")}
        </Button>
      </div>
    </form>
  );
}

function useActions(place: Place) {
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
  return { branch, removal };
}

/** What the reader may do with a message. */
function useEntries(
  place: Place,
  message: Message,
  aloud: ReturnType<typeof useReadAloud>,
  on: { edit: () => void; fork: () => void; remove: () => void },
): MenuEntry[] {
  const { t } = useTranslation("chat");
  const replying = useContext(ReplyContext);
  const own = message.authorMemberId === place.selfMemberId;
  const writes = own && place.rights.write;
  const text = message.bodyMd;
  const entry = (
    name: "reply" | "edit" | "fork" | "copy" | "delete",
    icon: IconName,
    onSelect: () => void,
  ) => ({ label: t(`messageActions.${name}`), icon, onSelect });
  const entries: (MenuEntry | false)[] = [
    replying !== undefined &&
      entry("reply", "msg", () => replying.onReply(message)),
    writes && entry("edit", "pen", on.edit),
    writes && entry("fork", "art", on.fork),
    aloud !== undefined && {
      label: aloud.label,
      icon: "mic",
      onSelect: aloud.toggle,
    },
    text !== "" &&
      entry("copy", "note", () => void navigator.clipboard.writeText(text)),
    (own || place.rights.moderate) && {
      ...entry("delete", "trash", on.remove),
      danger: true,
    },
  ];
  return entries.filter((one) => one !== false);
}

/** Beside a message: its time, the speaker and the « ⋯ » menu. */
function Tools({
  message,
  aloud,
  entries,
}: {
  message: Message;
  aloud: ReturnType<typeof useReadAloud>;
  entries: MenuEntry[];
}) {
  const { t } = useTranslation("chat");
  return (
    <span className="m-mtools">
      <time className="m-n2" dateTime={message.createdAt}>
        {timeOf(message.createdAt)}
      </time>
      {aloud === undefined ? null : (
        <SpeakButton aloud={aloud} className={dotsClass} />
      )}
      {entries.length === 0 ? null : (
        <ButtonMenu
          label={t("messageActions.menuLabel")}
          entries={entries}
          className={dotsClass}
        >
          <Icon name="dots" />
        </ButtonMenu>
      )}
    </span>
  );
}

function Menu({
  place,
  message,
  children,
}: {
  place: Place;
  message: Message;
  children: (parts: MessageParts) => ReactNode;
}) {
  const { t } = useTranslation("chat");
  const [editing, setEditing] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [tapped, setTapped] = useState(false);
  const aloud = useReadAloud(message.bodyMd);
  const { branch, removal } = useActions(place);
  const own = message.authorMemberId === place.selfMemberId;
  const entries = useEntries(place, message, aloud, {
    edit: () => setEditing(true),
    fork: () => branch.mutate(() => forkMessage(message.id)),
    remove: () => setDeleting(true),
  });
  const editor = editing ? (
    <Editor
      message={message}
      pending={branch.isPending}
      onCancel={() => setEditing(false)}
      onSend={(body) => branch.mutate(() => forkMessage(message.id, body))}
    />
  ) : null;
  const tools = (
    <Tools
      message={message}
      aloud={own ? undefined : aloud}
      entries={entries}
    />
  );
  return (
    <>
      <RightClickMenu entries={entries}>
        {/* Fields, links and selected text keep the browser's own menu. */}
        {/* biome-ignore lint/a11y/noStaticElementInteractions: only filters the right click; the "⋯" button is the accessible way */}
        <div className="m-mwrap" onContextMenu={keepNativeMenu}>
          {children({
            editor,
            tools,
            onTap: (event) => {
              if (onPhone() && !onNative(event)) setTapped(true);
            },
          })}
        </div>
      </RightClickMenu>
      {tapped ? (
        <MessageSheet
          text={message.bodyMd}
          entries={entries}
          onClose={() => setTapped(false)}
        />
      ) : null}
      {branch.error === null ? null : (
        <p role="alert" className="text-xs text-danger">
          {branch.error.message}
        </p>
      )}
      {deleting ? (
        <FormDialog
          title={t("messageActions.deleteTitle")}
          submitLabel={t("messageActions.deleteConfirm")}
          danger
          state={removal}
          onClose={() => setDeleting(false)}
          onSubmit={() => removal.mutate(message.id)}
        >
          <p className="text-sm text-ink-2">{t("messageActions.deleteBody")}</p>
        </FormDialog>
      ) : null}
    </>
  );
}

const noParts: MessageParts = {
  editor: null,
  tools: null,
  onTap: undefined,
};

/** A message's content with its "⋯" menu, where the context allows it. */
export function MessageActions({
  message,
  children,
}: {
  message: Message;
  children: (parts: MessageParts) => ReactNode;
}) {
  const place = useContext(MessageActionsContext);
  if (place === undefined) return children(noParts);
  return (
    <Menu place={place} message={message}>
      {children}
    </Menu>
  );
}
