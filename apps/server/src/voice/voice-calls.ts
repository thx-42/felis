import { createElevenLabs } from "@ai-sdk/elevenlabs";
import { createOpenAI } from "@ai-sdk/openai";
import { APICallError, generateSpeech, transcribe } from "ai";
import { AppError } from "../errors.ts";
import { asFelis } from "../runs/model.ts";
import type { VoicePreset } from "./voice-catalog.ts";

export type VoiceAccess = {
  preset: VoicePreset;
  baseUrl: string;
  apiKey: string;
};

/** A provider that stops answering must not hold a request forever. */
const VOICE_TIMEOUT_MS = 60_000;

type TranscriptionInput = {
  model: string;
  audio: Uint8Array;
  language?: string | undefined;
};

type SpeechInput = { model: string; voice: string; text: string };

export type SpokenAudio = { bytes: Uint8Array; mediaType: string };

function failure(cause: unknown): AppError {
  const status = APICallError.isInstance(cause) ? cause.statusCode : undefined;
  if (status === 401 || status === 403) {
    return new AppError(
      "PROVIDER_REJECTED",
      "providers:errors.providerRejected",
      { cause },
    );
  }
  return new AppError(
    "PROVIDER_UNREACHABLE",
    "providers:errors.providerUnreachable",
    { cause },
  );
}

function openAI(access: VoiceAccess) {
  return createOpenAI({
    baseURL: access.baseUrl,
    apiKey: access.apiKey,
    fetch: asFelis,
  });
}

/**
 * ElevenLabs' SDK always calls api.elevenlabs.io; carry its paths to the
 * provider's own base URL, as the preset's URL or a test's does.
 */
function elevenLabsFetch(baseUrl: string): typeof fetch {
  const root = baseUrl.replace(/\/+$/, "");
  return (input, init) => {
    const original = new URL(
      input instanceof Request ? input.url : input.toString(),
    );
    const target = new URL(
      `${root}${original.pathname.replace(/^\/v1/, "")}${original.search}`,
    );
    return asFelis(target, init);
  };
}

function elevenLabs(access: VoiceAccess) {
  return createElevenLabs({
    apiKey: access.apiKey,
    fetch: elevenLabsFetch(access.baseUrl),
  });
}

function transcriptionOptions(
  access: VoiceAccess,
  language: string | undefined,
) {
  if (language === undefined) return {};
  if (access.preset === "openai") return { openai: { language } };
  return { elevenlabs: { languageCode: language } };
}

export async function transcribeWith(
  access: VoiceAccess,
  input: TranscriptionInput,
): Promise<string> {
  try {
    const providerOptions = transcriptionOptions(access, input.language);
    const model =
      access.preset === "openai"
        ? openAI(access).transcription(input.model)
        : elevenLabs(access).transcription(input.model);
    const { text } = await transcribe({
      model,
      audio: input.audio,
      providerOptions,
      abortSignal: AbortSignal.timeout(VOICE_TIMEOUT_MS),
    });
    return text;
  } catch (cause) {
    throw failure(cause);
  }
}

export async function speakWith(
  access: VoiceAccess,
  input: SpeechInput,
): Promise<SpokenAudio> {
  try {
    const model =
      access.preset === "openai"
        ? openAI(access).speech(input.model)
        : elevenLabs(access).speech(input.model);
    const { audio } = await generateSpeech({
      model,
      text: input.text,
      voice: input.voice,
      outputFormat: "mp3",
      abortSignal: AbortSignal.timeout(VOICE_TIMEOUT_MS),
    });
    return { bytes: audio.uint8Array, mediaType: audio.mediaType };
  } catch (cause) {
    throw failure(cause);
  }
}
