import { useLayoutEffect, useRef, useState } from "react";
import { i18n } from "../i18n/i18n.ts";
import { ApiError } from "../lib/api.ts";
import { type SuggestSource, useMentionMenu } from "./mention-menu.tsx";
import type { LocalCommand } from "./mention-trigger.ts";
import {
  localCommand,
  newThreadCommand,
  type SessionCommand,
  sessionCommand,
} from "./mention-trigger.ts";
import type { useDraft } from "./use-draft.ts";

/** What felis answers itself, where the conversation allows it. */
type Handled = {
  onCommand?: ((command: LocalCommand) => void) | undefined;
  /** `/new` and `/clear`. */
  onNewThread?: ((title: string | undefined) => Promise<void>) | undefined;
  onTemporary?: (() => Promise<void>) | undefined;
  onSession?: ((command: SessionCommand) => Promise<void>) | undefined;
};

/** The text field's caret, its / @ # $ menu and what Enter does. */
export function useInput(
  draft: ReturnType<typeof useDraft>,
  suggest: SuggestSource | undefined,
  {
    onCommand,
    onNewThread,
    onTemporary,
    onSession,
  }: Pick<Handled, "onCommand" | "onNewThread" | "onTemporary" | "onSession">,
) {
  const field = useRef<HTMLTextAreaElement>(null);
  const [caret, setCaret] = useState(0);
  const pendingCaret = useRef<number | null>(null);
  const mention = useMentionMenu({
    source: suggest,
    text: draft.text,
    caret,
    onApply(next, pick) {
      draft.setText(next.text);
      if (pick) draft.addPick(pick);
      setCaret(next.caret);
      pendingCaret.current = next.caret;
    },
  });
  // Placed right after the new text renders, before any further key: a later
  // frame would pull back the caret past what was typed meanwhile.
  useLayoutEffect(() => {
    const at = pendingCaret.current;
    if (at === null) return;
    pendingCaret.current = null;
    field.current?.setSelectionRange(at, at);
  });
  /** The typed command stays until the thread exists. */
  async function open(create: () => Promise<void>): Promise<void> {
    draft.setError(undefined);
    try {
      await create();
      draft.setText("");
    } catch (failure) {
      draft.setError(
        failure instanceof ApiError
          ? failure.message
          : i18n.t("chat:composer.createFailed"),
      );
    }
  }
  function submit(): void {
    const created = newThreadCommand(draft.text);
    if (created && onNewThread) {
      void open(() => onNewThread(created.title));
      return;
    }
    if (draft.text.trim() === "/temp" && onTemporary) {
      void open(onTemporary);
      return;
    }
    const asked = sessionCommand(draft.text);
    if (asked && onSession) {
      void open(() => onSession(asked));
      return;
    }
    const command = localCommand(draft.text);
    const allowed = command !== "devtools" || suggest?.devtools === true;
    if (command && allowed && onCommand) {
      onCommand(command);
      draft.setText("");
      return;
    }
    void draft.submit();
  }
  return { field, setCaret, mention, submit };
}
