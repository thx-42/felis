import { maxSpokenChars } from "@felis/shared";
import { desktopBridge } from "../desktop/bridge.ts";
import { currentLocale } from "../i18n/i18n.ts";
import { speakWithMac, stopMacVoice } from "./read-aloud.ts";
import { speechByApi } from "./voice-api.ts";
import { phoneVoice, voiceBridge } from "./voice-bridge.ts";
import type { VoiceSettings } from "./voice-settings.ts";

/** What is being read now: one at a time, the next replaces it. */
let current: { stop: () => void } | undefined;
/** Counts the readings, to tell the one that is on from an older one. */
let turn = 0;

/** Whether the chosen reader can work here: a device's own need its app. */
export function canReadAloud(settings: VoiceSettings): boolean {
  return settings.reading.kind === "api" || voiceBridge() !== undefined;
}

/** In a call, any browser that has a voice of its own may speak. */
export function canSpeakInCall(settings: VoiceSettings): boolean {
  return (
    canReadAloud(settings) ||
    (settings.reading.kind === "mac" && "speechSynthesis" in window)
  );
}

/** During a call, the call alone reads the answers. */
let calls = 0;
export const inCall = (): boolean => calls > 0;
export function beginCall(): () => void {
  calls += 1;
  return () => {
    calls -= 1;
    stopSpeaking();
  };
}

function play(audio: HTMLAudioElement, rate: number, onEnd: () => void): void {
  audio.playbackRate = rate;
  audio.addEventListener("ended", onEnd);
  audio.addEventListener("error", onEnd);
  current = {
    stop: () => {
      audio.pause();
      onEnd();
    },
  };
  void audio.play().catch(onEnd);
}

function playSamples(
  samples: Float32Array<ArrayBuffer>,
  sampleRate: number,
  onEnd: () => void,
): void {
  const context = new AudioContext();
  const buffer = context.createBuffer(1, samples.length, sampleRate);
  buffer.copyToChannel(samples, 0);
  const source = context.createBufferSource();
  source.buffer = buffer;
  source.connect(context.destination);
  const end = () => {
    void context.close();
    onEnd();
  };
  source.addEventListener("ended", end);
  current = { stop: () => source.stop() };
  source.start();
}

/**
 * Reads a text aloud with the chosen reader (D-197, D-200), replacing what
 * was being read; onEnd(true) when it could not. Returns a stop for this
 * reading alone: it does nothing once another has replaced it.
 */
export function speak(
  text: string,
  settings: VoiceSettings,
  onEnd: (failed: boolean) => void = () => undefined,
): () => void {
  stopSpeaking();
  const mine = ++turn;
  const stop = () => {
    if (turn === mine) stopSpeaking();
  };
  let ended = false;
  const finish = (failed: boolean) => {
    if (ended) return;
    ended = true;
    if (turn === mine) current = undefined;
    onEnd(failed);
  };
  const reading = settings.reading;
  const cut = text.slice(0, maxSpokenChars);
  const phone = phoneVoice();
  if (phone !== undefined && reading.kind !== "api") {
    current = {
      stop: () => {
        phone.stopReading();
        finish(false);
      },
    };
    phone
      .read(cut, {
        speaker: reading.kind === "local" ? reading.speaker : null,
        speed: settings.rate,
        language: currentLocale(),
      })
      .then(
        () => finish(false),
        () => finish(true),
      );
    return stop;
  }
  if (reading.kind === "mac") {
    current = {
      stop: () => {
        stopMacVoice();
        finish(false);
      },
    };
    speakWithMac(cut, reading.voiceURI, settings.rate, () => finish(false));
    return stop;
  }
  const stopped = { yes: false };
  current = {
    stop: () => {
      stopped.yes = true;
      finish(false);
    },
  };
  const fetched =
    reading.kind === "api"
      ? speechByApi(reading, cut).then((blob) => {
          if (stopped.yes) return;
          const audio = new Audio(URL.createObjectURL(blob));
          play(audio, settings.rate, () => {
            URL.revokeObjectURL(audio.src);
            finish(false);
          });
        })
      : (
          desktopBridge()?.speak(cut, {
            speaker: reading.speaker,
            speed: settings.rate,
            language: currentLocale(),
          }) ?? Promise.reject(new Error("no-voice"))
        ).then((audio) => {
          if (stopped.yes) return;
          playSamples(new Float32Array(audio.samples), audio.sampleRate, () =>
            finish(false),
          );
        });
  fetched.catch(() => finish(true));
  return stop;
}

export function stopSpeaking(): void {
  const playing = current;
  current = undefined;
  playing?.stop();
}
