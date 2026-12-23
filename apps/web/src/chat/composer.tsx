import type {
  ChoicesCard,
  Message,
  SidebarMember,
  Upload,
} from "@felis/shared";
import type { KeyboardEvent, ReactNode, RefObject } from "react";
import { useTranslation } from "react-i18next";
import { i18n } from "../i18n/i18n.ts";
import { cn } from "../lib/cn.ts";
import { isComposing } from "../lib/composing.ts";
import { useDictation } from "../voice/use-dictation.ts";
import { phoneVoice } from "../voice/voice-bridge.ts";
import { loadVoiceSettings } from "../voice/voice-settings.ts";
import { ComposerAbove } from "./composer-above.tsx";
import {
  DictationError,
  PlusButton,
  SendOrSpeak,
} from "./composer-actions.tsx";
import { ComposerField } from "./composer-field.tsx";
import { useComposerInbox } from "./composer-inbox.ts";
import { useInput } from "./composer-input.ts";
import type { SuggestSource } from "./mention-menu.tsx";
import type { LocalCommand, SessionCommand } from "./mention-trigger.ts";
import { QuestionPanel } from "./question-panel.tsx";
import { RefusalToggle } from "./refusal-toggle.tsx";
import { type Reply, type SendWith, useSendFlow } from "./send-flow.tsx";
import { useDraft, withDictation } from "./use-draft.ts";

function placeholder(
  choices: ChoicesCard | undefined,
  approving: boolean,
): string {
  if (approving) return i18n.t("chat:composer.refusalPlaceholder");
  return choices
    ? i18n.t("chat:composer.replyPlaceholder")
    : i18n.t("chat:composer.message");
}

/** What the form around the field does with a submit or dropped files. */
function formHandlers(
  submit: () => void,
  attach: (files: File[]) => void,
  onAttach: ((file: File) => Promise<Upload>) | undefined,
) {
  return {
    onSubmit: (event: { preventDefault: () => void }) => {
      event.preventDefault();
      submit();
    },
    onDragOver: (event: { preventDefault: () => void }) => {
      if (onAttach) event.preventDefault();
    },
    onDrop: (event: {
      preventDefault: () => void;
      dataTransfer: DataTransfer;
    }) => {
      event.preventDefault();
      attach([...event.dataTransfer.files]);
    },
  };
}

type ComposerProps = {
  embedded?: boolean;
  label: string;
  /** The question waiting for an answer, if the agent offered some. */
  choices?: ChoicesCard | undefined;
  /** Who asks it, as it looks now. */
  asker?: SidebarMember | undefined;
  /** A request waiting for a decision; a message then explains a refusal. */
  approval?: ReactNode;
  onSend: SendWith;
  /** The message being answered, picked by a right click. */
  reply?: Reply | undefined;
  onReply?: (message: Message | undefined) => void;
  /** Sends a file in the thread; absent where files are not offered. */
  onAttach?: ((file: File) => Promise<Upload>) | undefined;
  /** Passes the open question (× or Escape); absent when it must be answered. */
  onSkip?: (() => Promise<void>) | undefined;
  /** Who and what / @ # $ can name; absent, the menu stays closed. */
  suggest?: SuggestSource | undefined;
  /** /usage, /stats and /devtools, answered by felis itself (D-050). */
  onCommand?: ((command: LocalCommand) => void) | undefined;
  /** `/new`; absent where no thread can be opened. */
  onNewThread?: ((title: string | undefined) => Promise<void>) | undefined;
  /** `/temp`; absent where no thread can be opened. */
  onTemporary?: (() => Promise<void>) | undefined;
  /** `/sessions`, `/summary`, `/rename`; absent outside conversations. */
  onSession?: ((command: SessionCommand) => Promise<void>) | undefined;
  /** The thread whose unsent text is kept when one leaves it. */
  draftKey?: string | undefined;
  /** Beside the attach button: what a surface adds to the input (a code session's model). */
  tools?: ReactNode;
  /** A strip joined to the top of the box: what the agents are doing. */
  activity?: ReactNode;
  /** Discreet hint under the box, e.g. how a message steers an active run. */
  hint?: ReactNode;
};

export function Composer({
  embedded,
  label,
  choices,
  asker,
  approval,
  onSend,
  reply,
  onReply = () => undefined,
  onAttach,
  onSkip,
  suggest,
  onCommand,
  onNewThread,
  onTemporary,
  onSession,
  draftKey,
  tools,
  activity,
  hint,
}: ComposerProps) {
  const flow = useSendFlow({ onSend, reply, onReply });
  const draft = useDraft(choices, flow.send, draftKey);
  const handled = { onCommand, onNewThread, onTemporary, onSession };
  const { field, setCaret, mention, submit } = useInput(
    draft,
    suggest,
    handled,
  );
  const dictation = useVoiceAndInbox(draft, field);
  const attach = attacher(draft, onAttach);
  const onKeyDown = keyHandler({
    menu: mention.onKeyDown,
    submit,
    hasApproval: approval !== undefined,
    ...(reply && { dropReply: () => onReply(undefined) }),
  });
  const handlers = formHandlers(submit, attach, onAttach);
  return (
    <form className={cn("m-cmpf", embedded && "m-emb")} {...handlers}>
      {approval ? null : activity}
      <ComposerAbove
        draft={draft}
        approval={approval}
        skip={choices ? undefined : onSkip}
        panel={flow.panel}
      />
      {approval ? (
        <RefusalToggle ready={draft.ready}>{activity}</RefusalToggle>
      ) : null}
      {choices === undefined || approval ? null : (
        <QuestionPanel
          card={choices}
          asker={asker}
          picked={draft.picked}
          onPick={draft.setTicked}
          onSkip={onSkip}
          onAnswer={draft.answer}
          send={flow.send}
        />
      )}
      {tools ? <div className="m-flx m-ctools">{tools}</div> : null}
      <div data-tour="composer" className="m-cmp">
        {mention.menu}
        {onAttach || onTemporary ? (
          <PlusButton
            onPick={onAttach ? attach : undefined}
            onTemporary={onTemporary}
            onWrite={(text) => {
              draft.setText(text);
              field.current?.focus();
            }}
          />
        ) : null}
        <div className="m-fld">
          <ComposerField
            field={field}
            draft={draft}
            setCaret={setCaret}
            onKeyDown={onKeyDown}
            attach={attach}
            members={suggest?.members ?? []}
            label={label}
            placeholder={placeholder(choices, approval !== undefined)}
          />
          <SendOrSpeak dictation={dictation} ready={draft.ready} />
        </div>
      </div>
      <ComposerStatus
        error={dictation.error}
        uploading={draft.files.uploading > 0}
        hint={hint}
      />
    </form>
  );
}

/** What reaches the field besides typing: the voice and the other panels. */
function useVoiceAndInbox(
  draft: ReturnType<typeof useDraft>,
  field: RefObject<HTMLTextAreaElement | null>,
) {
  useComposerInbox(draft.setText, field, draft.addChip);
  return useDictation((spoken) => {
    if (phoneVoice() !== undefined && !loadVoiceSettings().sendDictation) {
      // Left in the box, to read again before sending.
      draft.setText((typed) => withDictation(typed, spoken));
      return;
    }
    void draft.submitDictation(spoken);
  });
}

/** Under the box: what went wrong, what is still on its way. */
function ComposerStatus({
  error,
  uploading,
  hint,
}: {
  error: string | undefined;
  uploading: boolean;
  hint?: ReactNode;
}) {
  const { t } = useTranslation("chat");
  return (
    <>
      <DictationError message={error} />
      {uploading ? (
        <output className="m-note">{t("composer.uploading")}</output>
      ) : null}
      {hint}
    </>
  );
}

/** Dropped, pasted or picked files, where files are offered. */
function attacher(
  draft: ReturnType<typeof useDraft>,
  onAttach: ((file: File) => Promise<Upload>) | undefined,
) {
  return (files: File[]) => {
    if (onAttach && files.length > 0) {
      void draft.files.attach(files, onAttach, draft.setError);
    }
  };
}

/** Enter sends, Escape gives up the reply; the / @ # $ menu comes first. */
function keyHandler(input: {
  menu: (event: KeyboardEvent<HTMLTextAreaElement>) => boolean;
  submit: () => void;
  hasApproval: boolean;
  dropReply?: () => void;
}) {
  return (event: KeyboardEvent<HTMLTextAreaElement>): void => {
    if (isComposing(event)) return;
    if (input.menu(event)) return;
    if (event.key === "Escape" && input.dropReply) {
      event.preventDefault();
      input.dropReply();
      return;
    }
    if (event.key === "Enter" && !event.shiftKey) {
      // ⌘↵ authorizes a pending call: the field does not send its text then.
      if (input.hasApproval && (event.metaKey || event.ctrlKey)) return;
      event.preventDefault();
      input.submit();
    }
  };
}
