import { watchPause } from "./pause.ts";

/** Mono samples at 16 kHz, which the Mac's dictation model reads. */
const sampleRate = 16_000;

/** The microphone, open until the caller stops or drops it. */
export type Recording = {
  /** Stops the microphone and gives what was said, mono at 16 kHz. */
  stop(): Promise<Float32Array>;
  /** Stops the microphone and drops what was said. */
  cancel(): void;
};

async function decode(blob: Blob): Promise<Float32Array> {
  const context = new AudioContext({ sampleRate });
  try {
    const audio = await context.decodeAudioData(await blob.arrayBuffer());
    return new Float32Array(audio.getChannelData(0));
  } finally {
    await context.close();
  }
}

function openRecording(stream: MediaStream): Recording {
  const recorder = new MediaRecorder(stream);
  const chunks: Blob[] = [];
  recorder.ondataavailable = (event) => {
    if (event.data.size > 0) chunks.push(event.data);
  };
  let ended = false;
  let failure: Error | undefined;
  const stopped = new Promise<void>((resolve) => {
    recorder.onstop = () => resolve();
    recorder.onerror = () => {
      failure = new Error("recording failed");
      resolve();
    };
  });
  const stopTracks = () => {
    for (const track of stream.getTracks()) track.stop();
  };
  recorder.start();
  return {
    async stop() {
      if (ended) return new Float32Array(0);
      ended = true;
      if (recorder.state !== "inactive") recorder.stop();
      await stopped;
      stopTracks();
      if (failure !== undefined) throw failure;
      return decode(new Blob(chunks, { type: recorder.mimeType }));
    },
    cancel() {
      if (ended) return;
      ended = true;
      if (recorder.state !== "inactive") recorder.stop();
      stopTracks();
    },
  };
}

/**
 * The microphone of a call: `onPause` once a sentence is over. When nothing was
 * said, `stop` gives nothing, so that no noise is taken for words.
 */
export async function startSentence(onPause: () => void): Promise<Recording> {
  const stream = await navigator.mediaDevices.getUserMedia({
    audio: { echoCancellation: true, noiseSuppression: true },
  });
  const recording = openRecording(stream);
  const pause = watchPause(stream, onPause);
  return {
    async stop() {
      const heard = pause.heard();
      pause.stop();
      const samples = await recording.stop();
      return heard ? samples : new Float32Array(0);
    },
    cancel() {
      pause.stop();
      recording.cancel();
    },
  };
}

/** Opens the microphone; `stop` gives what was said, `cancel` throws it away. */
export async function startRecording(): Promise<Recording> {
  const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
  try {
    return openRecording(stream);
  } catch (failure) {
    for (const track of stream.getTracks()) track.stop();
    throw failure;
  }
}
