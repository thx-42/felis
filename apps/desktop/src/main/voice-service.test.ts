import { EventEmitter } from "node:events";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, expect, test, vi } from "vitest";

type FakeWorker = EventEmitter & {
  pid: number;
  messages: unknown[];
  killed: boolean;
  postMessage(message: unknown): void;
  kill(): void;
};

const state = vi.hoisted(() => ({ workers: [] as FakeWorker[] }));

class Worker extends EventEmitter implements FakeWorker {
  pid = 4242;
  messages: unknown[] = [];
  killed = false;

  postMessage(message: unknown): void {
    this.messages.push(message);
  }

  kill(): void {
    this.killed = true;
  }
}

vi.mock("electron", () => ({
  utilityProcess: {
    fork: () => {
      const worker = new Worker();
      state.workers.push(worker);
      return worker;
    },
  },
}));

const { VoiceError, VoiceService } = await import("./voice-service.ts");

let dir: string;

beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), "felis-voice-service-"));
  await mkdir(join(dir, "supertonic-3"), { recursive: true });
  await writeFile(join(dir, "supertonic-3", "voice.bin"), "voice");
  state.workers = [];
});

afterEach(async () => {
  vi.unstubAllGlobals();
  await rm(dir, { recursive: true, force: true });
});

const options = { speaker: 0, speed: 1, language: "en" };

async function speak(service: InstanceType<typeof VoiceService>) {
  return service.speak("hello", options);
}

async function workerAt(index: number): Promise<FakeWorker> {
  await vi.waitFor(() => {
    expect(state.workers.length).toBeGreaterThan(index);
  });
  const worker = state.workers[index];
  if (worker === undefined) throw new Error("no worker was started");
  return worker;
}

test("stopping a worker rejects its pending request at once", async () => {
  const voice = new VoiceService(dir, () => undefined);
  const pending = speak(voice);
  const worker = await workerAt(0);
  expect(worker.messages).toHaveLength(1);
  voice.stop();
  await expect(pending).rejects.toBeInstanceOf(VoiceError);
  expect(worker.killed).toBe(true);
});

test("an exiting old worker only rejects its own waiters", async () => {
  const voice = new VoiceService(dir, () => undefined);
  const first = speak(voice);
  const oldWorker = await workerAt(0);
  voice.stop();
  await expect(first).rejects.toBeInstanceOf(VoiceError);
  const second = speak(voice);
  const newWorker = await workerAt(1);
  let settled: string | undefined;
  void second.then(
    () => {
      settled = "done";
    },
    () => {
      settled = "failed";
    },
  );
  oldWorker.emit("exit", 1);
  await Promise.resolve();
  expect(settled).toBeUndefined();
  const request = newWorker.messages[0] as { id: number } | undefined;
  if (request === undefined) throw new Error("no request was sent");
  newWorker.emit("message", {
    id: request.id,
    ok: true,
    samples: new Float32Array([1]),
    sampleRate: 16_000,
  });
  await expect(second).resolves.toEqual({
    samples: new Float32Array([1]),
    sampleRate: 16_000,
  });
  voice.stop();
});

test("a request that never answers fails on its own timeout", async () => {
  const voice = new VoiceService(dir, () => undefined, 20);
  const pending = speak(voice);
  await expect(pending).rejects.toBeInstanceOf(VoiceError);
  voice.stop();
});

test("removing a model waits for its in-flight install to stop", async () => {
  const gate = Promise.withResolvers<void>();
  const started = Promise.withResolvers<void>();
  vi.stubGlobal("fetch", (_url: string, init?: RequestInit) => {
    started.resolve();
    return new Promise<Response>((_resolve, reject) => {
      init?.signal?.addEventListener("abort", () => {
        void gate.promise.then(() => reject(new Error("aborted")));
      });
    });
  });
  const voice = new VoiceService(dir, () => undefined);
  await voice.install("canary-180m");
  await started.promise;
  const removing = voice.remove("canary-180m");
  let removed = false;
  void removing.then(() => {
    removed = true;
  });
  await new Promise((resolve) => setTimeout(resolve, 10));
  expect(removed).toBe(false);
  gate.resolve();
  await removing;
  expect(removed).toBe(true);
});
