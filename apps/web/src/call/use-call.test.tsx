// @vitest-environment happy-dom
import { type Message, messageSchema, type ThreadState } from "@felis/shared";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { quietBridge, voiceModelsIn } from "../desktop/testing.ts";
import type { Recording } from "../voice/record.ts";
import { useCall } from "./use-call.ts";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

let root: ReturnType<typeof createRoot> | undefined;
const read: string[] = [];
let endReading = () => undefined as undefined;

beforeEach(() => {
  read.length = 0;
  class Utterance extends EventTarget {
    text: string;
    constructor(text: string) {
      super();
      this.text = text;
    }
  }
  vi.stubGlobal("SpeechSynthesisUtterance", Utterance);
  vi.stubGlobal("speechSynthesis", {
    cancel: () => undefined,
    getVoices: () => [],
    speak: (utterance: Utterance) => {
      read.push(utterance.text);
      endReading = () => void utterance.dispatchEvent(new Event("end"));
    },
  });
});

afterEach(() => {
  act(() => root?.unmount());
  root = undefined;
  delete window.felisDesktop;
  document.body.replaceChildren();
  vi.unstubAllGlobals();
});

const message = (id: string, authorMemberId: string, bodyMd: string): Message =>
  messageSchema.parse({
    id,
    authorMemberId,
    bodyMd,
    runId: null,
    createdAt: "2026-12-01T10:00:00Z",
    card: null,
    mentions: {},
  });

const stateOf = (messages: Message[]) =>
  ({
    messages,
    runs: [],
    toolCalls: [],
    selfMemberId: "me",
    origin: null,
    cursor: 0,
  }) as unknown as ThreadState;

function Probe({
  open,
}: {
  open: (onPause: () => void) => Promise<Recording>;
}) {
  return <output>{useCall("t1", open).phase}</output>;
}

test("a call listens, sends, reads the answer, then listens again", async () => {
  const sent: unknown[] = [];
  const old = message("m1", "cat", "Bonjour");
  let server = stateOf([old]);
  const said = message("m2", "me", "Quel temps ?");
  vi.stubGlobal(
    "fetch",
    vi.fn(async (_path: string, init?: RequestInit) => {
      if (init?.method !== "POST") return Response.json(server);
      sent.push(JSON.parse(String(init.body)));
      server = stateOf([old, said]);
      return Response.json(said);
    }),
  );
  window.felisDesktop = {
    ...quietBridge(),
    voice: async () => voiceModelsIn({ state: "installed", bytes: 1 }),
    transcribe: async () => "Quel temps ?",
  };
  let pause = () => undefined as undefined;
  let opened = 0;
  const open = async (onPause: () => void): Promise<Recording> => {
    opened += 1;
    pause = () => void onPause();
    return {
      stop: async () => new Float32Array([0.1]),
      cancel: () => undefined,
    };
  };
  const client = new QueryClient({
    defaultOptions: { queries: { staleTime: Number.POSITIVE_INFINITY } },
  });
  client.setQueryData(["thread", "t1"], stateOf([old]));
  const element = document.createElement("div");
  document.body.append(element);
  root = createRoot(element);
  await act(async () =>
    root?.render(
      <QueryClientProvider client={client}>
        <Probe open={open} />
      </QueryClientProvider>,
    ),
  );
  await vi.waitFor(() => expect(opened).toBe(1));
  expect(element.textContent).toBe("listening");
  await act(async () => pause());
  await vi.waitFor(() => expect(sent).toEqual([{ bodyMd: "Quel temps ?" }]));
  await vi.waitFor(() => expect(client.isFetching()).toBe(0));
  await act(async () =>
    client.setQueryData(
      ["thread", "t1"],
      stateOf([old, said, message("m3", "cat", "Il fait **beau**.")]),
    ),
  );
  await vi.waitFor(() => expect(read).toEqual(["Il fait beau."]));
  expect(element.textContent).toBe("speaking");
  expect(opened).toBe(1);
  await act(async () => endReading());
  await vi.waitFor(() => expect(opened).toBe(2));
});
