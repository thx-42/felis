// @vitest-environment happy-dom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, test } from "vitest";
import { setPhone } from "../push/testing.ts";
import { DictateButton } from "./dictate-button.tsx";
import { canReadAloud, speak, stopSpeaking } from "./speaker.ts";
import { useDictation } from "./use-dictation.ts";
import { defaultVoiceSettings } from "./voice-settings.ts";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

const roots: ReturnType<typeof createRoot>[] = [];

afterEach(() => {
  stopSpeaking();
  act(() => {
    for (const root of roots.splice(0)) root.unmount();
  });
  setPhone(undefined);
  document.body.replaceChildren();
});

function Probe({ onText }: { onText: (text: string) => void }) {
  const dictation = useDictation(onText, {
    startRecording: async () => ({
      stop: async () => new Float32Array([0.1]),
      cancel: () => undefined,
    }),
  });
  if (!dictation.available) return null;
  const { state, seconds, toggle } = dictation;
  return <DictateButton state={state} seconds={seconds} onToggle={toggle} />;
}

test("the phone's model hears what is dictated, and silences the reading", async () => {
  const heard: string[] = [];
  let stopped = 0;
  setPhone({
    voice: async () => ({ "parakeet-v3": { state: "installed", bytes: 1 } }),
    transcribe: async (samples, model) => `${model}: ${samples.length}`,
    read: () => new Promise(() => undefined),
    stopReading: () => stopped++,
  });
  const container = document.body.appendChild(document.createElement("div"));
  const root = createRoot(container);
  roots.push(root);
  await act(async () =>
    root.render(<Probe onText={(text) => heard.push(text)} />),
  );
  speak("Bonjour.", defaultVoiceSettings);
  const mic = () => {
    const button = container.querySelector("button");
    if (button === null) throw new Error("no microphone");
    return button;
  };
  await act(async () => mic().click());
  expect(stopped).toBe(1);
  expect(mic().getAttribute("aria-label")).toBe("Terminer la dictée");
  await act(async () => mic().click());
  expect(heard).toEqual(["parakeet-v3: 1"]);
});

test("the phone reads with its own voice or Supertonic, and can be stopped", async () => {
  const asked: unknown[] = [];
  const ends: boolean[] = [];
  let release: () => void = () => undefined;
  expect(canReadAloud(defaultVoiceSettings)).toBe(false);
  setPhone({
    read: (text, options) => {
      asked.push([text, options]);
      return new Promise((resolve) => {
        release = resolve;
      });
    },
    stopReading: () => release(),
  });
  expect(canReadAloud(defaultVoiceSettings)).toBe(true);
  speak("Un.", defaultVoiceSettings, (failed) => ends.push(failed));
  const reading = { kind: "local", model: "supertonic-3", speaker: 4 } as const;
  const stop = speak(
    "Deux.",
    { ...defaultVoiceSettings, reading, rate: 1.25 },
    (failed) => ends.push(failed),
  );
  stop();
  expect(ends).toEqual([false, false]);
  expect(asked).toEqual([
    ["Un.", { speaker: null, speed: 1, language: "fr" }],
    ["Deux.", { speaker: 4, speed: 1.25, language: "fr" }],
  ]);
});

test("a reading the phone cannot do says so", async () => {
  setPhone({ read: () => Promise.reject(new Error("no-voice")) });
  const failed = await new Promise<boolean>((resolve) =>
    speak("Un.", defaultVoiceSettings, resolve),
  );
  expect(failed).toBe(true);
});
