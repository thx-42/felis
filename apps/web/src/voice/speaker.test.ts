// @vitest-environment happy-dom
import { afterEach, expect, test } from "vitest";
import { speak, stopSpeaking } from "./speaker.ts";
import { loadVoiceSettings } from "./voice-settings.ts";

let cancels = 0;
// The Mac's voices are not in the test DOM: only what is asked of them counts.
Object.assign(window, {
  speechSynthesis: {
    cancel: () => cancels++,
    getVoices: () => [],
    speak: () => undefined,
  },
  SpeechSynthesisUtterance: class {
    rate = 1;
    addEventListener() {}
  },
});

afterEach(() => stopSpeaking());

test("an older reading cannot stop the one that replaced it", () => {
  const ended: string[] = [];
  const settings = loadVoiceSettings();
  const stopFirst = speak("Un.", settings, () => ended.push("first"));
  const stopSecond = speak("Deux.", settings, () => ended.push("second"));
  expect(ended).toEqual(["first"]);
  const asked = cancels;
  stopFirst();
  expect(cancels).toBe(asked);
  expect(ended).toEqual(["first"]);
  stopSecond();
  expect(ended).toEqual(["first", "second"]);
});
