import type { Message, ThreadState } from "@felis/shared";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { threadQuery } from "../chat/thread-query.ts";
import { useThreadActions } from "../chat/use-thread.ts";
import { errorText } from "../settings/errors.ts";
import { plainText } from "../voice/read-aloud.ts";
import { type Recording, startSentence } from "../voice/record.ts";
import { beginCall, canSpeakInCall, speak } from "../voice/speaker.ts";
import { useDictation } from "../voice/use-dictation.ts";
import { loadVoiceSettings } from "../voice/voice-settings.ts";

export type CallPhase =
  /** No way to listen or to speak is chosen yet. */
  | "unready"
  | "listening"
  | "transcribing"
  | "thinking"
  | "speaking"
  /** The agent waits for a press on the screen. */
  | "needs"
  /** Stopped by a problem: the person starts again. */
  | "stopped";

/** An answer that never starts, such as a full account: back to listening. */
const patienceMs = 6_000;

const isAnswer = (message: Message, self: string) =>
  message.authorMemberId !== self &&
  !message.hidden &&
  message.bodyMd.trim() !== "";

/** The answers that arrived since the call began, each given once. */
function useAnswers(state: ThreadState | undefined) {
  const seen = useRef<Set<string> | undefined>(undefined);
  const [waiting, setWaiting] = useState<string[]>([]);
  useEffect(() => {
    if (state === undefined) return;
    const { messages, selfMemberId } = state;
    const before = seen.current;
    seen.current = new Set(messages.map(({ id }) => id));
    if (before === undefined) return;
    const fresh = messages.filter(
      (message) => !before.has(message.id) && isAnswer(message, selfMemberId),
    );
    if (fresh.length > 0) {
      setWaiting((texts) => [
        ...texts,
        ...fresh.map(({ bodyMd }) => plainText(bodyMd)),
      ]);
    }
  }, [state]);
  return { waiting, clear: () => setWaiting([]) };
}

/**
 * A conversation by voice, hands free: it listens until a pause, sends what
 * was said as a message, reads the answer aloud, then listens again.
 */
export function useCall(
  threadId: string,
  open: (onPause: () => void) => Promise<Recording> = startSentence,
) {
  const state = useQuery(threadQuery(threadId)).data;
  const { post } = useThreadActions(threadId);
  const answers = useAnswers(state);
  const [sent, setSent] = useState(false);
  const [speaking, setSpeaking] = useState(false);
  const [failure, setFailure] = useState<string>();
  const toggle = useRef<() => void>(() => undefined);
  const say = (text: string) => {
    setSent(true);
    post(text).catch((error: unknown) => {
      setFailure(errorText(error));
      setSent(false);
    });
  };
  const dictation = useDictation(say, {
    startRecording: () => open(() => toggle.current()),
  });
  toggle.current = dictation.toggle;
  useEffect(() => beginCall(), []);

  const running = state?.runs.some((run) => run.status === "running") ?? false;
  const needs =
    state?.runs.some((run) => run.status === "waiting") === true &&
    answers.waiting.length === 0;
  const ready = dictation.available && canSpeakInCall(loadVoiceSettings());
  const error = failure ?? dictation.error;

  const text = answers.waiting.join("\n\n");
  const { clear } = answers;
  // biome-ignore lint/correctness/useExhaustiveDependencies: `clear` changes at each render.
  useEffect(() => {
    if (text === "" || running || speaking || dictation.state !== "idle")
      return;
    clear();
    setSent(false);
    setSpeaking(true);
    speak(text, loadVoiceSettings(), () => setSpeaking(false));
  }, [text, running, speaking, dictation.state]);

  useEffect(() => {
    if (!sent || running || needs) return;
    const timer = setTimeout(() => setSent(false), patienceMs);
    return () => clearTimeout(timer);
  }, [sent, running, needs]);

  const free = !sent && !running && !needs && !speaking && text === "";
  const listens = ready && state !== undefined && free && error === undefined;
  useEffect(() => {
    if (listens && dictation.state === "idle") dictation.toggle();
  }, [listens, dictation.state, dictation.toggle]);

  return {
    phase: phaseOf({
      ready,
      error,
      speaking,
      needs,
      state: dictation.state,
      free,
    }),
    error,
    retry() {
      setFailure(undefined);
      dictation.toggle();
    },
    /** Sends now, without waiting for the pause. */
    done: dictation.toggle,
  };
}

function phaseOf(now: {
  ready: boolean;
  error: string | undefined;
  speaking: boolean;
  needs: boolean;
  free: boolean;
  state: ReturnType<typeof useDictation>["state"];
}): CallPhase {
  if (!now.ready) return "unready";
  if (now.speaking) return "speaking";
  if (now.state !== "idle") return now.state;
  if (now.needs) return "needs";
  if (now.error !== undefined) return "stopped";
  return now.free ? "listening" : "thinking";
}
