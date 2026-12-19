import type { Message } from "@felis/shared";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import {
  createContext,
  type MouseEvent,
  type ReactNode,
  useContext,
  useEffect,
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
import { Button } from "../ui/button.tsx";
import { plainText } from "../voice/read-aloud.ts";
import { SpeakButton } from "../voice/speak-button.tsx";
import { canReadAloud, speak, stopSpeaking } from "../voice/speaker.ts";
import { loadVoiceSettings } from "../voice/voice-settings.ts";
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

type Place = NonNullable<React.ContextType<typeof MessageActionsContext>>;

const dotsClass =
  "grid size-[var(--touch)] place-items-center rounded-sm text-ink-3 hover:bg-hover hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent md:size-7";

function keepNativeMenu(event: MouseEvent): void {
  const [target] = event.nativeEvent.composedPath();
  const native =
    target instanceof Element &&
    target.closest("input, textarea, select, a, img, video") !== null;
  if (native || window.getSelection()?.isCollapsed === false) {
    event.stopPropagation();
  }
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
      className="flex flex-col gap-2"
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
          if (event.key === "Escape") onCancel();
          if (
            event.key === "Enter" &&
            !event.shiftKey &&
            !event.nativeEvent.isComposing
          ) {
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

function useReadAloud(markdown: string): MenuEntry | undefined {
  const { t } = useTranslation("chat");
  const [reading, setReading] = useState(false);
  const [failed, setFailed] = useState(false);
  useEffect(
    () => () => {
      if (reading) stopSpeaking();
    },
    [reading],
  );
  if (!canReadAloud(loadVoiceSettings()) || markdown.trim() === "") {
    return undefined;
  }
  const label = reading
    ? t("readAloud.stop")
    : failed
      ? t("readAloud.failed")
      : t("readAloud.read");
  return {
    label,
    onSelect: () => {
      if (reading) {
        stopSpeaking();
        setReading(false);
        return;
      }
      setReading(true);
      setFailed(false);
      speak(plainText(markdown), loadVoiceSettings(), (failure) => {
        setReading(false);
        setFailed(failure);
      });
    },
  };
}

function Menu({
  place,
  message,
  children,
}: {
  place: Place;
  message: Message;
  children: (editor: ReactNode) => ReactNode;
}) {
  const { t } = useTranslation("chat");
  const [editing, setEditing] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const readEntry = useReadAloud(message.bodyMd);
  const { branch, removal } = useActions(place);
  const own = message.authorMemberId === place.selfMemberId;
  const mine: MenuEntry[] = [
    { label: t("messageActions.edit"), onSelect: () => setEditing(true) },
    {
      label: t("messageActions.fork"),
      onSelect: () => branch.mutate(() => forkMessage(message.id)),
    },
  ];
  const replying = useContext(ReplyContext);
  const entries: MenuEntry[] = [
    ...(replying
      ? [
          {
            label: t("messageActions.reply"),
            onSelect: () => replying.onReply(message),
          },
        ]
      : []),
    ...(own && place.rights.write ? mine : []),
    ...(readEntry === undefined ? [] : [readEntry]),
    ...(own || place.rights.moderate
      ? [
          {
            label: t("messageActions.delete"),
            danger: true,
            onSelect: () => setDeleting(true),
          },
        ]
      : []),
  ];
  const editor = editing ? (
    <Editor
      message={message}
      pending={branch.isPending}
      onCancel={() => setEditing(false)}
      onSend={(body) => branch.mutate(() => forkMessage(message.id, body))}
    />
  ) : null;
  return (
    <>
      <RightClickMenu entries={entries}>
        <div className="group relative">
          {/* Fields, links and selected text keep the browser's own menu. */}
          {/* biome-ignore lint/a11y/noStaticElementInteractions: only filters the right click; the "⋯" button is the accessible way */}
          <div onContextMenu={keepNativeMenu}>{children(editor)}</div>
          {/* Quiet until hovered or focused: a long press opens the same menu on touch. */}
          <div className="pointer-events-none absolute -top-1 right-0 flex opacity-0 focus-within:pointer-events-auto focus-within:opacity-100 md:group-hover:pointer-events-auto md:group-hover:opacity-100">
            {own ? null : (
              <SpeakButton markdown={message.bodyMd} className={dotsClass} />
            )}
            {entries.length === 0 ? null : (
              <ButtonMenu
                label={t("messageActions.menuLabel")}
                entries={entries}
                className={dotsClass}
              >
                ⋯
              </ButtonMenu>
            )}
          </div>
        </div>
      </RightClickMenu>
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

/** A message's content with its "⋯" menu, where the context allows it. */
export function MessageActions({
  message,
  children,
}: {
  message: Message;
  /** The message, or its editor in place of its text. */
  children: (editor: ReactNode) => ReactNode;
}) {
  const place = useContext(MessageActionsContext);
  if (place === undefined) return children(null);
  return (
    <Menu place={place} message={message}>
      {children}
    </Menu>
  );
}
