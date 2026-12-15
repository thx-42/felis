import { join } from "node:path";
import {
  type LocalDictationModel,
  type LocalVoiceModel,
  localVoiceModelSchema,
  type SpokenAudio,
  type VoiceModels,
  type VoiceState,
} from "@felis/shared";
import { type UtilityProcess, utilityProcess } from "electron";
import {
  type VoiceReply,
  type VoiceRequest,
  voiceReplySchema,
} from "../voice/worker-api.ts";
import { logger } from "./log.ts";
import {
  installModel,
  modelDir,
  modelInstalled,
  removeModel,
  VoiceInstallError,
  voiceModels,
} from "./voice-model.ts";

/** The models leave memory after this long without use (D-197). */
const idleMs = 5 * 60_000;
/** A request that never answers must not hold a caller forever. */
const requestWithinMs = 2 * 60_000;

export class VoiceError extends Error {
  readonly code: "no-voice" | "failed";

  constructor(code: "no-voice" | "failed") {
    super(code);
    this.code = code;
  }
}

type Waiting = {
  generation: number;
  done: (reply: VoiceReply & { ok: true }) => void;
  fail: (error: Error) => void;
  timer: NodeJS.Timeout;
};
type Install = { abort: AbortController; done: Promise<void> };
type Worker = { child: UtilityProcess; generation: number };
type Request =
  | Omit<Extract<VoiceRequest, { kind: "transcribe" }>, "id">
  | Omit<Extract<VoiceRequest, { kind: "speak" }>, "id">;

/** The voice models of this Mac, and the process that runs them. */
export class VoiceService {
  readonly #dir: string;
  readonly #onState: (models: VoiceModels) => void;
  readonly #requestWithinMs: number;
  /** Installs under way, or failed: the disk says the rest. */
  readonly #states = new Map<LocalVoiceModel, VoiceState>();
  readonly #installing = new Map<LocalVoiceModel, Install>();
  #worker: Worker | undefined;
  #generation = 0;
  #idle: NodeJS.Timeout | undefined;
  #nextId = 0;
  readonly #waiting = new Map<number, Waiting>();

  constructor(
    dir: string,
    onState: (models: VoiceModels) => void,
    requestMs = requestWithinMs,
  ) {
    this.#dir = dir;
    this.#onState = onState;
    this.#requestWithinMs = requestMs;
  }

  async models(): Promise<VoiceModels> {
    const entries = await Promise.all(
      localVoiceModelSchema.options.map(
        async (model) => [model, await this.#stateOf(model)] as const,
      ),
    );
    return Object.fromEntries(entries) as VoiceModels;
  }

  /** Starts the download; its progress and its end come through onState. */
  async install(model: LocalVoiceModel): Promise<VoiceModels> {
    if (!this.#installing.has(model)) {
      const abort = new AbortController();
      const done = this.#install(model, abort);
      this.#installing.set(model, { abort, done });
    }
    return this.models();
  }

  async remove(model: LocalVoiceModel): Promise<VoiceModels> {
    const running = this.#installing.get(model);
    running?.abort.abort();
    this.#stopWorker();
    if (running !== undefined) await running.done;
    await removeModel(this.#dir, model);
    this.#set(model, undefined);
    return this.models();
  }

  async transcribe(
    model: LocalDictationModel,
    samples: Float32Array<ArrayBuffer>,
    language: string,
  ): Promise<string> {
    await this.#require(model);
    const dir = modelDir(this.#dir, model);
    const reply = await this.#ask({
      kind: "transcribe",
      model,
      modelDir: dir,
      language,
      samples,
    });
    return "text" in reply ? reply.text : "";
  }

  async speak(
    text: string,
    options: { speaker: number; speed: number; language: string },
  ): Promise<SpokenAudio> {
    await this.#require("supertonic-3");
    const dir = modelDir(this.#dir, "supertonic-3");
    const reply = await this.#ask({
      kind: "speak",
      modelDir: dir,
      text,
      ...options,
    });
    if (!("samples" in reply)) throw new VoiceError("failed");
    return { samples: reply.samples, sampleRate: reply.sampleRate };
  }

  stop(): void {
    for (const { abort } of this.#installing.values()) abort.abort();
    this.#stopWorker();
  }

  async #stateOf(model: LocalVoiceModel): Promise<VoiceState> {
    const known = this.#states.get(model);
    if (known !== undefined) return known;
    const { bytes } = voiceModels[model];
    return (await modelInstalled(this.#dir, model))
      ? { state: "installed", bytes }
      : { state: "absent", bytes };
  }

  async #require(model: LocalVoiceModel): Promise<void> {
    if (!(await modelInstalled(this.#dir, model))) {
      throw new VoiceError("no-voice");
    }
  }

  async #install(
    model: LocalVoiceModel,
    abort: AbortController,
  ): Promise<void> {
    const { signal } = abort;
    const total = voiceModels[model].archiveBytes;
    let shown = 0;
    this.#set(model, { state: "installing", done: 0, total });
    try {
      await installModel(
        this.#dir,
        model,
        (done) => {
          // About every percent: enough for a progress bar.
          if (done - shown < total / 100) return;
          shown = done;
          this.#set(model, { state: "installing", done, total });
        },
        signal,
      );
      this.#set(model, undefined);
    } catch (error) {
      logger.warn({ err: error, model }, "voice model install failed");
      const reason =
        error instanceof VoiceInstallError ? error.reason : "download";
      this.#set(
        model,
        signal.aborted ? undefined : { state: "failed", reason },
      );
    } finally {
      if (this.#installing.get(model)?.abort === abort) {
        this.#installing.delete(model);
      }
    }
  }

  #set(model: LocalVoiceModel, state: VoiceState | undefined): void {
    if (state === undefined) this.#states.delete(model);
    else this.#states.set(model, state);
    void this.models().then(this.#onState);
  }

  #ask(request: Request): Promise<VoiceReply & { ok: true }> {
    const worker = this.#workerNow();
    const id = this.#nextId++;
    const reply = new Promise<VoiceReply & { ok: true }>((done, fail) => {
      const timer = setTimeout(() => {
        const waiting = this.#waiting.get(id);
        if (waiting === undefined) return;
        this.#waiting.delete(id);
        waiting.fail(new VoiceError("failed"));
      }, this.#requestWithinMs);
      this.#waiting.set(id, {
        generation: worker.generation,
        done,
        fail,
        timer,
      });
    });
    worker.child.postMessage({ ...request, id });
    return reply;
  }

  #workerNow(): Worker {
    clearTimeout(this.#idle);
    this.#idle = setTimeout(() => this.#stopWorker(), idleMs);
    if (this.#worker !== undefined) return this.#worker;
    const generation = ++this.#generation;
    const child = utilityProcess.fork(
      join(import.meta.dirname, "voice-worker.cjs"),
      [],
      { serviceName: "felis-voice" },
    );
    const worker = { child, generation };
    child.on("message", (message: unknown) => this.#onMessage(worker, message));
    child.on("exit", () => {
      if (this.#worker === worker) this.#worker = undefined;
      this.#rejectGeneration(generation);
    });
    this.#worker = worker;
    return worker;
  }

  #onMessage(worker: Worker, message: unknown): void {
    const reply = voiceReplySchema.safeParse(message);
    if (!reply.success || this.#worker?.generation !== worker.generation) {
      return;
    }
    const waiting = this.#waiting.get(reply.data.id);
    if (waiting === undefined || waiting.generation !== worker.generation) {
      return;
    }
    clearTimeout(waiting.timer);
    this.#waiting.delete(reply.data.id);
    if (reply.data.ok) waiting.done(reply.data);
    else {
      logger.warn({ error: reply.data.error }, "voice model failed");
      waiting.fail(new VoiceError("failed"));
    }
  }

  #rejectGeneration(generation: number): void {
    for (const [id, waiting] of this.#waiting) {
      if (waiting.generation !== generation) continue;
      clearTimeout(waiting.timer);
      this.#waiting.delete(id);
      waiting.fail(new VoiceError("failed"));
    }
  }

  #stopWorker(): void {
    clearTimeout(this.#idle);
    const worker = this.#worker;
    this.#worker = undefined;
    if (worker === undefined) return;
    this.#rejectGeneration(worker.generation);
    worker.child.kill();
  }
}
