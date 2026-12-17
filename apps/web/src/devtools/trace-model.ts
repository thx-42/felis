import {
  type ContextCategory,
  contextCategories,
  type DevtoolsEntry,
  type DevtoolsEntryType,
  type DevtoolsTrace,
} from "@felis/shared";

export const compactAt = 0.9;
export const largeResultTokens = 8000;

export const categoryColors: Record<ContextCategory, string> = {
  system: "#9a9aa3",
  tools: "#5eead4",
  context: "#c4a5ff",
  messages: "#7b93ff",
  results: "#fbbf24",
  images: "#f472b6",
};

export const typeColors: Record<DevtoolsEntryType, string> = {
  SYSTEM: "var(--c-system, #9a9aa3)",
  TOOLS: "var(--c-tools, #5eead4)",
  CONTEXT: "var(--c-context, #c4a5ff)",
  USER: "var(--c-messages, #7b93ff)",
  AGENT: "#38bdf8",
  REQUEST: "var(--ink, #ededef)",
  THINK: "var(--ink-3, #85858e)",
  RESPONSE: "#b7c4ff",
  CALL: "#fcd34d",
  AUTH: "var(--ok, #4ade80)",
  RESULT: "var(--c-results, #fbbf24)",
  IMAGE: "var(--c-images, #f472b6)",
  ERROR: "var(--danger, #f87171)",
};

export function entryColor(entry: DevtoolsEntry): string {
  if (entry.type === "AUTH" && entry.verdict === "deny") return "var(--danger)";
  return typeColors[entry.type];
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
  };
}

export function stackedAreas(
  points: readonly TracePoint[],
  windowTokens: number,
) {
  const n = points.length;
  if (n === 0) return [];
  const scale = Math.max(windowTokens, 1);
  const y = (value: number) => 100 - (value / scale) * 100;
  let bottoms = points.map(() => 0);
  const paths: { category: ContextCategory; d: string }[] = [];
  for (const category of contextCategories) {
    const tops = points.map(
      (point, index) => (bottoms[index] ?? 0) + point.composition[category],
    );
    let d = "";
    for (const [index, value] of tops.entries()) {
      const x0 = (index / n) * 1000;
      const x1 = ((index + 1) / n) * 1000;
      d += `${index === 0 ? "M" : "L"}${x0},${y(value)}L${x1},${y(value)}`;
    }
    for (let index = n - 1; index >= 0; index -= 1) {
      const x0 = (index / n) * 1000;
      const x1 = ((index + 1) / n) * 1000;
      const bottom = y(bottoms[index] ?? 0);
      d += `L${x1},${bottom}L${x0},${bottom}`;
    }
    paths.push({ category, d: `${d}Z` });
    bottoms = tops;
  }
  return paths;
}

export function severityOf(point: TracePoint): "warn" | "error" | undefined {
  if (point.issues.some((issue) => issue.severity === "error")) return "error";
  if (point.issues.some((issue) => issue.severity === "warn")) return "warn";
  return undefined;
}
