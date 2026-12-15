import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { createWriteStream } from "node:fs";
import { mkdir, readdir, rename, rm, stat } from "node:fs/promises";
import { join } from "node:path";
import { Readable, Transform } from "node:stream";
import { pipeline } from "node:stream/promises";
import { promisify } from "node:util";
import type { LocalVoiceModel } from "@felis/shared";

export type ModelSource = {
  url: string;
  sha256: string;
  /** The folder the archive unpacks to. */
  folder: string;
  /** A file the model cannot run without: there once it is whole. */
  marker: string;
};

type CatalogEntry = ModelSource & {
  archiveBytes: number;
  /** What it takes once unpacked. */
  bytes: number;
};

const releases = "https://github.com/k2-fsa/sherpa-onnx/releases/download";

/** The models the Mac app can run, as sherpa-onnx publishes them (D-197, D-200). */
export const voiceModels: Record<LocalVoiceModel, CatalogEntry> = {
  "parakeet-v3": {
    url: `${releases}/asr-models/sherpa-onnx-nemo-parakeet-tdt-0.6b-v3-int8.tar.bz2`,
    sha256: "1495e91b59d7fc53ddca91f3431758ec99f8fa253fdb0e1e851be0f72b14b0f9",
    archiveBytes: 487_211_443,
    bytes: 670_000_000,
    folder: "sherpa-onnx-nemo-parakeet-tdt-0.6b-v3-int8",
    marker: "tokens.txt",
  },
  "canary-180m": {
    url: `${releases}/asr-models/sherpa-onnx-nemo-canary-180m-flash-en-es-de-fr-int8.tar.bz2`,
    sha256: "7a38ed8b13f014ad632b09ff8d22e0c6f1359dd046af9235d281dfae841b9ab9",
    archiveBytes: 153_692_328,
    bytes: 207_000_000,
    folder: "sherpa-onnx-nemo-canary-180m-flash-en-es-de-fr-int8",
    marker: "tokens.txt",
  },
  "whisper-turbo": {
    url: `${releases}/asr-models/sherpa-onnx-whisper-turbo.tar.bz2`,
    sha256: "b11acbbcd660b44a8e0df33724feb5aaa709cf65668f2823d59f656312544f22",
    archiveBytes: 563_790_207,
    bytes: 1_040_000_000,
    folder: "sherpa-onnx-whisper-turbo",
    marker: "turbo-tokens.txt",
  },
  "supertonic-3": {
    url: `${releases}/tts-models/sherpa-onnx-supertonic-3-tts-int8-2026-05-11.tar.bz2`,
    sha256: "82fa96f91c4ef8abaae3a14a3f4153facf88bed821d1f7331cec2700f432c427",
    archiveBytes: 128_774_318,
    bytes: 145_000_000,
    folder: "sherpa-onnx-supertonic-3-tts-int8-2026-05-11",
    marker: "voice.bin",
  },
};

export class VoiceInstallError extends Error {
  readonly reason: "download" | "checksum" | "extract";

  constructor(reason: "download" | "checksum" | "extract", detail: string) {
    super(`voice model ${reason}: ${detail}`);
    this.reason = reason;
  }
}

/** Where an unpacked model lives: `<voice>/<model>`. */
export const modelDir = (voiceDir: string, model: LocalVoiceModel) =>
  join(voiceDir, model);

export async function modelInstalled(
  voiceDir: string,
  model: LocalVoiceModel,
  marker: string = voiceModels[model].marker,
): Promise<boolean> {
  const found = await stat(join(modelDir(voiceDir, model), marker)).catch(
    () => undefined,
  );
  return found !== undefined;
}

/** Downloads while hashing: the archive is unpacked only if its SHA-256 matches. */
async function download(
  source: ModelSource,
  file: string,
  onBytes: (done: number) => void,
  signal: AbortSignal,
): Promise<void> {
  const response = await fetch(source.url, { signal }).catch(
    (error: unknown) => {
      throw new VoiceInstallError("download", String(error));
    },
  );
  if (!response.ok || response.body === null) {
    throw new VoiceInstallError("download", `HTTP ${response.status}`);
  }
  const hash = createHash("sha256");
  let done = 0;
  const count = new Transform({
    transform(chunk: Buffer, _encoding, next) {
      hash.update(chunk);
      done += chunk.length;
      onBytes(done);
      next(null, chunk);
    },
  });
  await pipeline(
    Readable.fromWeb(response.body),
    count,
    createWriteStream(file),
    { signal },
  ).catch((error: unknown) => {
    throw new VoiceInstallError("download", String(error));
  });
  if (hash.digest("hex") !== source.sha256) {
    throw new VoiceInstallError(
      "checksum",
      "the archive is not the expected one",
    );
  }
}

/**
 * Installs a model into `voiceDir`, replacing nothing until it is whole:
 * download, check, unpack aside, then move into place.
 */
export async function installModel(
  voiceDir: string,
  model: LocalVoiceModel,
  onBytes: (done: number) => void,
  signal: AbortSignal,
  source: ModelSource = voiceModels[model],
): Promise<void> {
  await mkdir(voiceDir, { recursive: true });
  const archive = join(voiceDir, `${model}.download.tar.bz2`);
  const unpacked = join(voiceDir, `${model}.unpacking`);
  await rm(unpacked, { recursive: true, force: true });
  try {
    await download(source, archive, onBytes, signal);
    await mkdir(unpacked);
    await promisify(execFile)("tar", ["-xjf", archive, "-C", unpacked], {
      signal,
    }).catch((error: unknown) => {
      throw new VoiceInstallError("extract", String(error));
    });
    const inside = join(unpacked, source.folder);
    if (!(await readdir(inside)).includes(source.marker)) {
      throw new VoiceInstallError("extract", `${source.marker} is missing`);
    }
    if (signal.aborted) {
      throw new VoiceInstallError("download", "cancelled");
    }
    await rm(join(inside, "test_wavs"), { recursive: true, force: true });
    await rm(modelDir(voiceDir, model), { recursive: true, force: true });
    if (signal.aborted) {
      throw new VoiceInstallError("download", "cancelled");
    }
    await rename(inside, modelDir(voiceDir, model));
  } finally {
    await rm(archive, { force: true });
    await rm(unpacked, { recursive: true, force: true });
  }
}

export async function removeModel(
  voiceDir: string,
  model: LocalVoiceModel,
): Promise<void> {
  await rm(modelDir(voiceDir, model), { recursive: true, force: true });
}
