import {
  type ContextCategory,
  contextCategories,
  type DevtoolsEntry,
  type DevtoolsEntryType,
  type DevtoolsTrace,
} from "@felis/shared";

export const compactAt = 0.9;
export const largeResultTokens = 8000;
export const durationScaleMs = 4800;

/** Hue per context category, as the mockup paints them. */
export const categoryHues: Record<ContextCategory, number> = {
  system: 275,
  tools: 200,
  context: 305,
  messages: 140,
  results: 50,
  images: 345,
};

/** Hue per entry type; a denied accord is red like an error. */
export const typeHues: Record<DevtoolsEntryType, number> = {
  SYSTEM: 275,
  TOOLS: 200,
  CONTEXT: 305,
  USER: 140,
  AGENT: 140,
  REQUEST: 255,
  THINK: 0,
  RESPONSE: 140,
  CALL: 200,
  AUTH: 75,
  RESULT: 50,
  IMAGE: 345,
  ERROR: 25,
};

export function entryHue(entry: DevtoolsEntry): number {
  if (entry.type === "AUTH" && entry.verdict === "deny") return 25;
  return typeHues[entry.type];
}

export type FullComposition = Record<ContextCategory, number>;

export function emptyComposition(): FullComposition {
  return {
    system: 0,
    tools: 0,
    context: 0,
    messages: 0,
    results: 0,
    images: 0,
  };
}

export function normalizeComposition(
  raw: Partial<Record<ContextCategory, number>> | undefined,
): FullComposition {
  const out = emptyComposition();
  for (const category of contextCategories)
    out[category] = raw?.[category] ?? 0;
  return out;
}

export function compositionTotal(
  comp: Partial<Record<ContextCategory, number>>,
): number {
  let total = 0;
  for (const category of contextCategories) total += comp[category] ?? 0;
  return total;
}

export type TraceProblemCode =
  | "largeResult"
  | "nearLimit"
  | "authDenied"
  | "toolError"
  | "error"
  | "requestError";

export type TraceProblem = {
  severity: "warn" | "error";
  code: TraceProblemCode;
  value?: number;
  detail?: string;
};

export type AlivePiece = {
  index: number;
  type: DevtoolsEntryType;
  category: ContextCategory;
  tokens: number;
};

export type TracePoint = {
  index: number;
  entry: DevtoolsEntry;
  composition: FullComposition;
  total: number;
  alive: AlivePiece[];
  issues: TraceProblem[];
};

export type TraceModel = {
  points: TracePoint[];
  types: DevtoolsEntryType[];
  entries: number;
  requestCount: number;
  tokensSent: number;
  startedAt: number;
  endedAt: number;
  durationMs: number;
  problemCount: number;
  /** Dollars the priced requests cost, null when no request has a known price. */
  costUsd: number | null;
};

const resetCategories: ContextCategory[] = [
  "system",
  "tools",
  "context",
  "results",
  "images",
];

type WalkState = { composition: FullComposition; alive: AlivePiece[] };

function advance(
  state: WalkState,
  entry: DevtoolsEntry,
  index: number,
): WalkState {
  let composition = state.composition;
  let alive = state.alive;
  if (entry.type === "SYSTEM") {
    composition = { ...composition };
    for (const category of resetCategories) composition[category] = 0;
    alive = alive.filter((piece) => piece.category === "messages");
  }
  if (entry.type === "REQUEST") {
    return { composition: normalizeComposition(entry.composition), alive };
  }
  if (entry.category !== null && entry.tokens !== null) {
    composition = {
      ...composition,
      [entry.category]: (composition[entry.category] ?? 0) + entry.tokens,
    };
    alive = [
      ...alive,
      {
        index,
        type: entry.type,
        category: entry.category,
        tokens: entry.tokens,
      },
    ];
  }
  return { composition, alive };
}

function problemsFor(
  entry: DevtoolsEntry,
  total: number,
  windowTokens: number,
): TraceProblem[] {
  const issues: TraceProblem[] = [];
  if (entry.type === "RESULT") {
    if (entry.tokens !== null && entry.tokens > largeResultTokens) {
      issues.push({
        severity: "warn",
        code: "largeResult",
        value: entry.tokens,
      });
    }
    if (entry.status === "error" || entry.status === "denied") {
      issues.push({ severity: "error", code: "toolError" });
    }
  }
  if (entry.type === "AUTH" && entry.verdict === "deny") {
    issues.push({ severity: "error", code: "authDenied" });
  }
  if (entry.type === "ERROR") issues.push({ severity: "error", code: "error" });
  if (entry.type === "REQUEST") {
    if (entry.error !== null) {
      issues.push({
        severity: "error",
        code: "requestError",
        detail: entry.error,
      });
    }
    if (windowTokens > 0 && total >= windowTokens * compactAt) {
      issues.push({ severity: "warn", code: "nearLimit", value: total });
    }
  }
  return issues;
}

function traceSpan(entries: readonly DevtoolsEntry[]): {
  startedAt: number;
  endedAt: number;
} {
  const first = entries[0];
  if (first === undefined) return { startedAt: 0, endedAt: 0 };
  let endedAt = first.at;
  for (const entry of entries) {
    endedAt = Math.max(endedAt, entry.at + (entry.durationMs ?? 0));
  }
  return { startedAt: first.at, endedAt };
}

export function buildTrace(
  trace: DevtoolsTrace,
  windowTokens: number,
): TraceModel {
  let state: WalkState = { composition: emptyComposition(), alive: [] };
  const points: TracePoint[] = [];
  for (const [index, entry] of trace.entries.entries()) {
    state = advance(state, entry, index);
    const composition = { ...state.composition };
    const total = compositionTotal(composition);
    const issues = problemsFor(entry, total, windowTokens);
    points.push({
      index,
      entry,
      composition,
      total,
      alive: [...state.alive],
      issues,
    });
  }
  const requests = points.filter((point) => point.entry.type === "REQUEST");
  const types: DevtoolsEntryType[] = [];
  for (const point of points) {
    if (!types.includes(point.entry.type)) types.push(point.entry.type);
  }
  const { startedAt, endedAt } = traceSpan(trace.entries);
  let costUsd: number | null = null;
  for (const point of requests) {
    if (point.entry.type !== "REQUEST") continue;
    const cost = point.entry.costUsd;
    if (cost !== null && cost !== undefined) {
      costUsd = (costUsd ?? 0) + cost;
    }
  }
  return {
    points,
    types,
    entries: points.length,
    requestCount: requests.length,
    tokensSent: requests.reduce((sum, point) => sum + point.total, 0),
    startedAt,
    endedAt,
    durationMs: Math.max(0, endedAt - startedAt),
    problemCount: points.filter((point) => point.issues.length > 0).length,
    costUsd,
  };
}

export function severityOf(point: TracePoint): "warn" | "error" | undefined {
  if (point.issues.some((issue) => issue.severity === "error")) return "error";
  if (point.issues.some((issue) => issue.severity === "warn")) return "warn";
  return undefined;
}
