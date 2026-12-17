import type {
  Composition,
  DevtoolsLive,
  LiveBlock,
  LivePhase,
  LiveRun,
} from "@felis/shared";
import type { TextStreamPart, ToolSet } from "ai";
import { estimateChars } from "./trace-sizes.ts";

type Part = TextStreamPart<ToolSet>;

/** What a step's start tells the live tab: who, where, what was sent. */
export type LiveStart = {
  runId: string;
  threadId: string;
  title: string;
  channel: string | null;
  agent: string;
  model: string;
  composition: Composition;
};

export type LiveEntry = Omit<LiveRun, "canStop" | "outputTokens"> & {
  /** Where each streamed tool input goes, by the provider's call id. */
  calls: Map<string, number>;
  /** Characters received in this step, blocks being cut to their last ones. */
  received: number;
};

/** A block keeps its last characters: the tab shows a stream, not an archive. */
export const blockLimit = 32_000;
const keep = (text: string) =>
  text.length > blockLimit ? `…${text.slice(-blockLimit)}` : text;

function appendText(
  entry: LiveEntry,
  kind: "think" | "text",
  delta: string,
): void {
  const last = entry.blocks.at(-1);
  if (last?.kind === kind) last.text = keep(last.text + delta);
  else entry.blocks.push({ kind, text: keep(delta) });
}

function callBlock(entry: LiveEntry, id: string, tool: string) {
  const index = entry.calls.get(id);
  const found = index === undefined ? undefined : entry.blocks[index];
  if (found?.kind === "call") return found;
  const block: LiveBlock & { kind: "call" } = {
    kind: "call",
    tool,
    input: "",
    done: false,
  };
  entry.calls.set(id, entry.blocks.push(block) - 1);
  return block;
}

function received(part: Part): number {
  if (part.type === "reasoning-delta" || part.type === "text-delta")
    return part.text.length;
  if (part.type === "tool-input-delta") return part.delta.length;
  return 0;
}

const phases: Partial<Record<Part["type"], LivePhase>> = {
  "reasoning-delta": "thinking",
  "text-delta": "writing",
  "tool-input-start": "calling",
  "tool-input-delta": "calling",
  "tool-call": "calling",
};

/** Applies one part of a model's stream to the run's live entry. */
export function applyPart(entry: LiveEntry, part: Part, now: number): void {
  const phase = phases[part.type];
  if (phase === undefined) return;
  entry.firstTokenAt ??= now;
  entry.phase = phase;
  entry.received += received(part);
  if (part.type === "reasoning-delta") appendText(entry, "think", part.text);
  if (part.type === "text-delta") appendText(entry, "text", part.text);
  if (part.type === "tool-input-start")
    callBlock(entry, part.id, part.toolName);
  if (part.type === "tool-input-delta") {
    const block = callBlock(entry, part.id, "");
    block.input = keep(block.input + part.delta);
  }
  if (part.type === "tool-call") {
    const block = callBlock(entry, part.toolCallId, part.toolName);
    if (block.input === "") {
      block.input = JSON.stringify(part.input, null, 2);
      entry.received += block.input.length;
    }
    block.tool ||= part.toolName;
    block.done = true;
  }
}

/** Estimated tokens of the whole step, not only of what the blocks kept. */
export const outputTokens = (entry: LiveEntry): number =>
  estimateChars(entry.received);

type Last = NonNullable<DevtoolsLive["last"]>;

/**
 * What the API-key runs of a nightly are doing now, kept in memory only
 * (D-277): the step being streamed, then the tool it runs.
 */
export function createLiveHub(clock: () => number = Date.now) {
  const runs = new Map<string, LiveEntry>();
  const listeners = new Set<() => void>();
  let last: Last | null = null;
  const changed = () => {
    for (const listener of listeners) listener();
  };
  return {
    stepStarted(start: LiveStart): void {
      const now = clock();
      const before = runs.get(start.runId);
      runs.set(start.runId, {
        ...start,
        startedAt: before?.startedAt ?? now,
        step: (before?.step ?? 0) + 1,
        stepStartedAt: now,
        firstTokenAt: null,
        phase: "waiting",
        tool: null,
        blocks: [],
        calls: new Map(),
        received: 0,
      });
      changed();
    },
    streamed(runId: string, part: Part): void {
      const entry = runs.get(runId);
      if (!entry || phases[part.type] === undefined) return;
      applyPart(entry, part, clock());
      changed();
    },
    toolStarted(runId: string, name: string): void {
      const entry = runs.get(runId);
      if (!entry) return;
      entry.phase = "tool";
      entry.tool = { name, startedAt: clock() };
      changed();
    },
    toolEnded(runId: string): void {
      const entry = runs.get(runId);
      if (!entry) return;
      entry.tool = null;
      changed();
    },
    runEnded(runId: string): void {
      const entry = runs.get(runId);
      if (!entry) return;
      runs.delete(runId);
      const { threadId, title, agent, step } = entry;
      last = { runId, threadId, title, agent, step, endedAt: clock() };
      changed();
    },
    entries: (): LiveEntry[] => [...runs.values()],
    last: (): Last | null => last,
    subscribe(listener: () => void): () => void {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}

export type LiveHub = ReturnType<typeof createLiveHub>;
