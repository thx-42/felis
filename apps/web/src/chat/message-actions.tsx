import type { Message } from "@felis/shared";
import {
  createContext,
  type MouseEvent,
  type ReactNode,
  useContext,
  useState,
} from "react";
import { useTranslation } from "react-i18next";
import { forkMessage } from "../app-views/branch-api.ts";
import { FormDialog } from "../app-views/form-dialog.tsx";
import {
  ButtonMenu,
  type MenuEntry,
  RightClickMenu,
} from "../app-views/menu.tsx";
import { onPhone } from "../kit/device.ts";
import { Icon } from "../kit/icon.tsx";
import { SpeakButton } from "../voice/speak-button.tsx";
import { useReadAloud } from "../voice/use-read-aloud.ts";
import { Editor } from "./message-editor.tsx";
import { useEntries, useMessageActions } from "./message-entries.ts";
import { timeOf } from "./message-frame.tsx";
import { MessageSheet } from "./message-sheet.tsx";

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
      /** The turn that said the last message: the only one to redo. */
      lastRunId?: string | undefined;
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

export type Place = NonNullable<
  React.ContextType<typeof MessageActionsContext>
>;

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
  const { branch, removal, redo, keep } = useMessageActions(place, message.id);
  const own = message.authorMemberId === place.selfMemberId;
  const entries = useEntries(place, message, aloud, {
    edit: () => setEditing(true),
    fork: () => branch.mutate(() => forkMessage(message.id)),
    remove: () => setDeleting(true),
    redo: () => redo.mutate(message.id),
    task: () => keep.mutate("task"),
    remember: () => keep.mutate("remember"),
  });
  const failure = branch.error ?? redo.error ?? keep.error;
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
      {failure === null ? null : (
        <p role="alert" className="text-xs text-danger">
          {failure.message}
        </p>
      )}
      {keep.data === undefined ? null : (
        <p role="status" className="m-kept">
          {t(`messageActions.${keep.data}Done`)}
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
