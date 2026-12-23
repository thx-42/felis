import {
  type ChoicesCard,
  type Mentions,
  messageBodyMaxLength,
  messageFilesMaxCount,
  type Upload,
} from "@felis/shared";
import { useCallback, useEffect, useRef, useState } from "react";
import { i18n } from "../i18n/i18n.ts";
import { ApiError } from "../lib/api.ts";
import type { InboxChip } from "./composer-inbox.ts";
import { replyBody } from "./reply-body.ts";

/** Something named in the draft from the menu: kept while its token is. */
export type Pick = {
  kind:
    | "member"
    | "group"
    | "file"
    | "artifact"
    | "card"
    | "project"
    | "note"
    | "skill";
  id: string;
  /** What stands for it in the text: @handle, @Group, #name, #title, $name. */
  token: string;
};

export type Send = (bodyMd: string, mentions: Mentions) => Promise<void>;

function errorMessage(failure: unknown): string {
  if (failure instanceof ApiError) return failure.message;
  return i18n.t("chat:draft.sendFailed");
}

/**
 * What a token may not run into. Latin, Greek and Cyrillic only: Japanese or
 * Chinese follow a name without a space.
 */
const wordGoesOn = String.raw`(?![\p{Script=Latin}\p{Script=Greek}\p{Script=Cyrillic}\p{N}_])`;

/** The tokens written whole: `@max` is not in `@maxime`. */
function tokensIn(text: string, picks: Pick[]): Set<string> {
  const longest = [...new Set(picks.map((pick) => pick.token))].sort(
    (a, b) => b.length - a.length,
  );
  const found = new Set<string>();
  let left = text;
  for (const token of longest) {
    const literal = token.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    // Taken out once found: `#Plan` is not in `#Plan B`.
    const rest = left.replace(new RegExp(literal + wordGoesOn, "gu"), "\0");
    if (rest !== left) found.add(token);
    left = rest;
  }
  return found;
}

/** The mentions still written in the text, plus the attached files. */
export function mentionsOf(
  text: string,
  picks: Pick[],
  attached: Upload[],
): Mentions {
  const tokens = tokensIn(text, picks);
  const kept = picks.filter((pick) => tokens.has(pick.token));
  const ids = (kind: Pick["kind"]) =>
    kept.filter((pick) => pick.kind === kind).map((pick) => pick.id);
  const groups = [...new Set(ids("group"))];
  const projects = [...new Set(ids("project"))];
  const notes = [...new Set(ids("note"))];
  return {
    members: [...new Set(ids("member"))],
    files: [...new Set([...attached.map((file) => file.id), ...ids("file")])],
    artifacts: [...new Set(ids("artifact"))],
    cards: [...new Set(ids("card"))],
    skills: [...new Set(ids("skill"))],
    ...(groups.length > 0 && { groups }),
    ...(projects.length > 0 && { projects }),
    ...(notes.length > 0 && { notes }),
  };
}

/** What was being written in each thread, kept while the app stays open. */
const kept = new Map<
  string,
  { text: string; attached: Upload[]; picks: Pick[] }
>();

/** Begins a message for the user, to be finished once its conversation opens. */
export function startDraft(key: string, text: string): void {
  kept.set(key, { text, attached: [], picks: [] });
}

function useAttachments(initial: Upload[] = []) {
  const [attached, setAttachedState] = useState<Upload[]>(initial);
  const attachedRef = useRef<Upload[]>(initial);
  const [uploading, setUploading] = useState(0);
  const leaving = useRef(0);
  const setAttached = useCallback((list: Upload[]) => {
    attachedRef.current = list;
    setAttachedState(list);
  }, []);
  async function attach(
    files: File[],
    upload: (file: File) => Promise<Upload>,
    onError: (text: string) => void,
  ): Promise<void> {
    const room =
      messageFilesMaxCount - attachedRef.current.length - leaving.current;
    if (files.length > room) {
      onError(
        i18n.t("chat:composer.tooManyFiles", { max: messageFilesMaxCount }),
      );
    }
    const accepted = room > 0 ? files.slice(0, room) : [];
    const count = (change: number) => {
      leaving.current += change;
      setUploading(leaving.current);
    };
    count(accepted.length);
    for (const file of accepted) {
      try {
        const sent = await upload(file);
        setAttached([...attachedRef.current, sent]);
      } catch (failure) {
        onError(errorMessage(failure));
      } finally {
        count(-1);
      }
    }
  }
  const remove = (id: string) =>
    setAttached(attachedRef.current.filter((file) => file.id !== id));
  const current = () => attachedRef.current;
  return { attached, current, setAttached, uploading, attach, remove };
}

/** What leaves: the ticked answers, the text, the files, then the notes. */
function bodyOf(
  picked: string[],
  text: string,
  attached: Upload[],
  chips: InboxChip[],
): string {
  const written = replyBody(picked, text);
  const lead = written || attached.map((file) => `#${file.name}`).join(" ");
  // Labelled notes travel with the message, after what was written.
  return [lead, ...chips.map((chip) => chip.text)]
    .filter((part) => part !== "")
    .join("\n\n");
}

type Sending = {
  body: string;
  mentions: Mentions;
  uploading: number;
  clear: () => void;
  restore: () => void;
};

/** Sends one draft: the field empties at once, a refused message comes back. */
function useDraftSender(onSend: Send) {
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | undefined>(undefined);
  async function run(input: Sending): Promise<void> {
    if (input.body.length === 0 || sending || input.uploading > 0) return;
    if (input.body.length > messageBodyMaxLength) {
      setError(i18n.t("chat:draft.tooLong", { max: messageBodyMaxLength }));
      return;
    }
    setSending(true);
    setError(undefined);
    input.clear();
    try {
      await onSend(input.body, input.mentions);
    } catch (failure) {
      input.restore();
      setError(errorMessage(failure));
    } finally {
      setSending(false);
    }
  }
  return { sending, error, setError, run };
}

/** A refused message, followed by what was typed while it was being sent. */
function after(refused: string, typed: string): string {
  return typed === "" ? refused : `${refused}\n\n${typed}`;
}

function useKeep(
  key: string | undefined,
  text: string,
  attached: Upload[],
  picks: Pick[],
): void {
  useEffect(() => {
    if (key === undefined) return;
    if (text === "" && attached.length === 0) kept.delete(key);
    else kept.set(key, { text, attached, picks });
  }, [key, text, attached, picks]);
}

/** What is already written, then what was said. */
export const withDictation = (typed: string, spoken: string) =>
  typed.trim() === "" ? spoken : `${typed.trimEnd()} ${spoken}`;

export function useDraft(
  choices: ChoicesCard | undefined,
  onSend: Send,
  /** The thread the draft belongs to; none keeps nothing. */
  key?: string,
) {
  const saved = kept.get(key ?? "");
  const [text, setText] = useState(saved?.text ?? "");
  // Ticks only count for the question they were made on.
  const [ticked, setTicked] = useState<string[]>([]);
  const [picks, setPicks] = useState<Pick[]>(saved?.picks ?? []);
  const files = useAttachments(saved?.attached);
  const [chips, setChips] = useState<InboxChip[]>([]);
  const { sending, error, setError, run } = useDraftSender(onSend);
  const picked = ticked.filter((item) => choices?.options.includes(item));
  const bodyMd = bodyOf(picked, text, files.attached, chips);
  useKeep(key, text, files.attached, picks);

  function send(written: string, body: string): Promise<void> {
    return run({
      body,
      mentions: mentionsOf(written, picks, files.attached),
      uploading: files.uploading,
      clear: () => {
        setText("");
        setTicked([]);
        setPicks([]);
        files.setAttached([]);
        setChips([]);
      },
      restore: () => {
        setText((typed) => after(written, typed));
        setTicked(ticked);
        setPicks(picks);
        files.setAttached([...files.attached, ...files.current()]);
        setChips(chips);
      },
    });
  }

  /** Sends what was dictated, after what is already written. */
  function submitDictation(spoken: string): Promise<void> {
    const joined = withDictation(text, spoken);
    return send(joined, bodyOf(picked, joined, files.attached, chips));
  }

  const ready = !sending && files.uploading === 0 && bodyMd.length > 0;
  return {
    text,
    setText,
    picked,
    setTicked,
    addPick: (pick: Pick) => setPicks((list) => [...list, pick]),
    files,
    chips,
    addChip: useCallback(
      (chip: InboxChip) => setChips((list) => [...list, chip]),
      [],
    ),
    removeChip: (index: number) =>
      setChips((list) => list.filter((_, at) => at !== index)),
    error,
    setError,
    ready,
    submit: () => send(text, bodyMd),
    /** One press on an answer sends it, with what is already written. */
    answer: (option: string) =>
      send(text, bodyOf([option], text, files.attached, chips)),
    submitDictation,
  };
}
