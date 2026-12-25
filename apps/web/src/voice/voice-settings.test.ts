// @vitest-environment happy-dom
import { afterEach, beforeEach, expect, test } from "vitest";
import { plainText } from "./read-aloud.ts";
import {
  defaultVoiceSettings,
  loadVoiceSettings,
  saveVoiceSettings,
  VOICE_STORAGE_KEY,
  type VoiceSettings,
} from "./voice-settings.ts";

beforeEach(() => localStorage.clear());
afterEach(() => localStorage.clear());

test("voice settings start with Parakeet and the Mac's voice", () => {
  expect(loadVoiceSettings()).toEqual({
    dictation: { kind: "local", model: "parakeet-v3" },
    reading: { kind: "mac", voiceURI: null },
    rate: 1,
    auto: false,
    sendDictation: false,
  });
});

test("saved settings are read back, an ElevenLabs reader included", () => {
  const settings: VoiceSettings = {
    dictation: { kind: "local", model: "canary-180m" },
    reading: {
      kind: "api",
      workspaceId: "ws1",
      providerId: "p1",
      model: "eleven_flash_v2_5",
      voice: "JBFqnCBsd6RMkjVDRZzb",
    },
    rate: 1.25,
    auto: true,
    sendDictation: false,
  };
  saveVoiceSettings(settings);
  expect(loadVoiceSettings()).toEqual(settings);
});

test("a corrupt or incomplete value falls back to the defaults", () => {
  localStorage.setItem(VOICE_STORAGE_KEY, "{not json");
  expect(loadVoiceSettings()).toEqual(defaultVoiceSettings);
  localStorage.setItem(VOICE_STORAGE_KEY, JSON.stringify({ rate: 2 }));
  expect(loadVoiceSettings()).toEqual(defaultVoiceSettings);
});

test("plainText turns a Markdown message into readable text", () => {
  const markdown = [
    "# Bilan de la nuit",
    "",
    "Trois mails **importants** t’attendent, voir [les factures](https://felis.example/factures).",
    "",
    "```ts",
    "const total = 42;",
    "```",
    "",
    "- la facture Hetzner",
    "- le devis d’Atelier Brique",
  ].join("\n");
  expect(plainText(markdown)).toBe(
    "Bilan de la nuit\n\nTrois mails importants t’attendent, voir les factures.\n\nla facture Hetzner\nle devis d’Atelier Brique",
  );
});
