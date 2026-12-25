import {
  type DictationEngine,
  dictationEngineSchema,
  type ReadingEngine,
  readingEngineSchema,
} from "@felis/shared";
import { useEffect, useState } from "react";
import { z } from "zod";

/** Where the voice preferences live in this browser (D-200). */
export const VOICE_STORAGE_KEY = "felis.voice";
const changed = "felis:voice-settings";

export const readAloudRates = [1, 1.25, 1.5] as const;

export const voiceSettingsSchema = z.object({
  dictation: dictationEngineSchema,
  reading: readingEngineSchema,
  rate: z.union([z.literal(1), z.literal(1.25), z.literal(1.5)]),
  auto: z.boolean(),
  /** On a phone: what is dictated leaves at once instead of waiting in the box. */
  sendDictation: z.boolean().default(false),
});

export type VoiceSettings = z.infer<typeof voiceSettingsSchema>;
export type { DictationEngine, ReadingEngine };

export const defaultVoiceSettings: VoiceSettings = {
  dictation: { kind: "local", model: "parakeet-v3" },
  reading: { kind: "mac", voiceURI: null },
  rate: 1,
  auto: false,
  sendDictation: false,
};

/** The preferences; anything missing or unreadable means the defaults. */
export function loadVoiceSettings(): VoiceSettings {
  if (typeof localStorage === "undefined") return { ...defaultVoiceSettings };
  try {
    const stored = localStorage.getItem(VOICE_STORAGE_KEY);
    if (stored === null) return { ...defaultVoiceSettings };
    const parsed = voiceSettingsSchema.safeParse(JSON.parse(stored));
    return parsed.success ? parsed.data : { ...defaultVoiceSettings };
  } catch {
    // Stored preferences are not worth failing over: start from the defaults.
    return { ...defaultVoiceSettings };
  }
}

export function saveVoiceSettings(settings: VoiceSettings): void {
  localStorage.setItem(VOICE_STORAGE_KEY, JSON.stringify(settings));
  window.dispatchEvent(new Event(changed));
}

/** The preferences, kept current when Réglages › Voix changes them. */
export function useVoiceSettings(): [
  VoiceSettings,
  (patch: Partial<VoiceSettings>) => void,
] {
  const [settings, setSettings] = useState(loadVoiceSettings);
  useEffect(() => {
    const reload = () => setSettings(loadVoiceSettings());
    window.addEventListener(changed, reload);
    return () => window.removeEventListener(changed, reload);
  }, []);
  const update = (patch: Partial<VoiceSettings>) =>
    saveVoiceSettings({ ...loadVoiceSettings(), ...patch });
  return [settings, update];
}
