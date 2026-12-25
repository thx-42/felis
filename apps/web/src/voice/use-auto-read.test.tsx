// @vitest-environment happy-dom
import type { Message } from "@felis/shared";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, test } from "vitest";
import { allRights, MessageActionsContext } from "../chat/message-actions.tsx";
import { quietBridge } from "../desktop/testing.ts";
import { useAutoRead } from "./use-auto-read.ts";
import { saveVoiceSettings } from "./voice-settings.ts";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

let spoken: string[] = [];
let root: Root;

beforeEach(() => {
  spoken = [];
  // The Mac's voices are not in the test DOM: only what is asked of them is checked.
  Object.assign(window, {
    felisDesktop: quietBridge(),
    speechSynthesis: {
      cancel: () => undefined,
      getVoices: () => [],
      speak: (utterance: { text: string }) => spoken.push(utterance.text),
    },
    SpeechSynthesisUtterance: class {
      text: string;
      voice: unknown;
      rate = 1;
      constructor(text: string) {
        this.text = text;
      }
      addEventListener() {}
    },
  });
  root = createRoot(document.createElement("div"));
});

afterEach(() => {
  act(() => root.unmount());
  localStorage.clear();
  delete window.felisDesktop;
});

function message(id: string, authorMemberId: string, bodyMd: string): Message {
  return {
    id,
    authorMemberId,
    bodyMd,
    runId: null,
    card: null,
    mentions: { members: [], files: [], artifacts: [], cards: [], skills: [] },
    createdAt: "2026-12-09T10:00:00.000Z",
  };
}

function Probe({ messages }: { messages: Message[] }) {
  useAutoRead(messages);
  return null;
}

function show(messages: Message[]) {
  act(() =>
    root.render(
      <MessageActionsContext.Provider
        value={{
          workspaceId: "w",
          threadId: "t",
          selfMemberId: "me",
          rights: allRights,
        }}
      >
        <Probe messages={messages} />
      </MessageActionsContext.Provider>,
    ),
  );
}

const old = message("m1", "pixel", "Déjà là");
const mine = message("m2", "me", "Qu'est-ce que j'ai demain ?");
const answer = message("m3", "pixel", "Demain : **dentiste** à 9 h.");

test("a new reply is read once it arrives, never the old ones nor mine", () => {
  saveVoiceSettings({
    dictation: { kind: "local", model: "parakeet-v3" },
    reading: { kind: "mac", voiceURI: null },
    rate: 1,
    auto: true,
    sendDictation: false,
  });
  show([old]);
  show([old, mine]);
  expect(spoken).toEqual([]);
  show([old, mine, answer]);
  expect(spoken).toEqual(["Demain : dentiste à 9 h."]);
});

test("nothing is read when « read each reply » is off", () => {
  show([old]);
  show([old, answer]);
  expect(spoken).toEqual([]);
});
