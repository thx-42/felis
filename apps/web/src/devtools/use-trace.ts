import type { DevtoolsEntryType, Locale } from "@felis/shared";
import {
  type DevtoolsRun,
  type DevtoolsTrace,
  devtoolsTraceSchema,
} from "@felis/shared";
import { useQuery } from "@tanstack/react-query";
import { type KeyboardEvent, useEffect, useState } from "react";
import { currentLocale } from "../i18n/i18n.ts";
import { api } from "../lib/api.ts";

export const defaultWindow = 128000;

/** GET /api/devtools/threads/:threadId: a nightly's administrator only. */
export function useTrace(threadId: string) {
  return useQuery({
    queryKey: ["devtools", "trace", threadId],
    queryFn: () =>
      api(
        `/api/devtools/threads/${encodeURIComponent(threadId)}`,
        devtoolsTraceSchema,
      ),
    enabled: threadId !== "",
    staleTime: 0,
    refetchOnMount: "always",
  });
}

/** The models that appear in the trace: requests first, then the runs. */
export function traceModels(trace: DevtoolsTrace): string[] {
  const models: string[] = [];
  for (const entry of trace.entries) {
    if (entry.type === "REQUEST" && !models.includes(entry.model)) {
      models.push(entry.model);
    }
  }
  for (const run of trace.runs) {
    if (!models.includes(run.model)) models.push(run.model);
  }
  return models;
}

/** The model whose window the field edits: the latest request, else a run. */
export function activeModel(trace: DevtoolsTrace | undefined): string {
  if (trace === undefined) return "";
  for (let index = trace.entries.length - 1; index >= 0; index -= 1) {
    const entry = trace.entries[index];
    if (entry?.type === "REQUEST") return entry.model;
  }
  return trace.runs.at(-1)?.model ?? "";
}

export function untracedAgents(runs: readonly DevtoolsRun[]): string[] {
  const agents: string[] = [];
  for (const run of runs) {
    if (run.traced) continue;
    const name = run.agent.startsWith("@") ? run.agent : `@${run.agent}`;
    if (!agents.includes(name)) agents.push(name);
  }
  return agents;
}

export function windowStorageKey(model: string): string {
  return `felis.devtools.window.${model}`;
}

export function readWindowTokens(model: string): number {
  try {
    const stored = globalThis.localStorage.getItem(windowStorageKey(model));
    const value = stored === null ? Number.NaN : Number(stored);
    return Number.isFinite(value) && value > 0
      ? Math.round(value)
      : defaultWindow;
  } catch {
    return defaultWindow;
  }
}

export function writeWindowTokens(model: string, value: number): void {
  try {
    globalThis.localStorage.setItem(windowStorageKey(model), String(value));
  } catch {
    // Storage refused: the field still works for this visit.
  }
}

export function formatNumber(
  value: number,
  locale: Locale = currentLocale(),
): string {
  return new Intl.NumberFormat(locale).format(value);
}

export function formatCompact(
  value: number,
  locale: Locale = currentLocale(),
): string {
  if (Math.abs(value) < 1000)
    return new Intl.NumberFormat(locale).format(value);
  return new Intl.NumberFormat(locale, {
    notation: "compact",
    maximumFractionDigits: 1,
  }).format(value);
}

export function contextPercent(total: number, windowTokens: number): number {
  if (windowTokens <= 0) return 0;
  return (total / windowTokens) * 100;
}

export function formatPercent(
  total: number,
  windowTokens: number,
  locale: Locale = currentLocale(),
): string {
  if (windowTokens <= 0) return "—";
  return new Intl.NumberFormat(locale, {
    style: "percent",
    maximumFractionDigits: 0,
  }).format(total / windowTokens);
}

export function formatDuration(
  ms: number | null | undefined,
  locale: Locale = currentLocale(),
): string {
  if (ms === null || ms === undefined) return "";
  const seconds = ms >= 1000;
  return new Intl.NumberFormat(locale, {
    style: "unit",
    unit: seconds ? "second" : "millisecond",
    unitDisplay: "short",
    maximumFractionDigits: seconds ? 1 : 0,
  }).format(seconds ? ms / 1000 : ms);
}

export function formatClock(
  at: number,
  locale: Locale = currentLocale(),
): string {
  return new Intl.DateTimeFormat(locale, {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  }).format(new Date(at));
}

export function formatDateTime(
  at: number,
  locale: Locale = currentLocale(),
): string {
  return new Intl.DateTimeFormat(locale, {
    dateStyle: "short",
    timeStyle: "short",
  }).format(new Date(at));
}

export function parseWindowTokens(text: string): number | undefined {
  const trimmed = text.trim();
  if (trimmed === "") return undefined;
  const value = Number(trimmed);
  return Number.isFinite(value) && value > 0 ? Math.round(value) : undefined;
}

export function useWindowPreference(modelName: string) {
  const [windowTokens, setWindowTokens] = useState(defaultWindow);
  const [windowInput, setWindowInput] = useState(String(defaultWindow));
  useEffect(() => {
    if (modelName === "") return;
    const stored = readWindowTokens(modelName);
    setWindowTokens(stored);
    setWindowInput(String(stored));
  }, [modelName]);
  function commitWindow(): void {
    const next = parseWindowTokens(windowInput);
    if (next === undefined) {
      setWindowInput(String(windowTokens));
      return;
    }
    setWindowTokens(next);
    setWindowInput(String(next));
    if (modelName !== "") writeWindowTokens(modelName, next);
  }
  return { windowTokens, windowInput, setWindowInput, commitWindow };
}
export type WindowControl = {
  input: string;
  onInput: (text: string) => void;
  onCommit: () => void;
};

export function useListFilters() {
  const [query, setQuery] = useState("");
  const [types, setTypes] = useState<Set<DevtoolsEntryType>>(new Set());
  const [issuesOnly, setIssuesOnly] = useState(false);
  function showAll(): void {
    setTypes(new Set());
    setIssuesOnly(false);
  }
  function selectTypes(list: readonly DevtoolsEntryType[]): void {
    setTypes(new Set(list));
    setIssuesOnly(false);
  }
  function selectProblems(): void {
    setTypes(new Set());
    setIssuesOnly(true);
  }
  return {
    query,
    setQuery,
    types,
    issuesOnly,
    showAll,
    selectTypes,
    selectProblems,
  };
}

export function onArrowKey(
  event: KeyboardEvent<HTMLDivElement>,
  selected: number,
  last: number,
  pick: (index: number) => void,
  exportOpen: boolean,
): void {
  if (exportOpen) return;
  const target = event.target as HTMLElement | null;
  if (target?.closest("input, textarea, select, [contenteditable='true']")) {
    return;
  }
  if (
    event.key === "ArrowLeft" ||
    event.key === "ArrowUp" ||
    event.key === "k"
  ) {
    event.preventDefault();
    pick(Math.max(0, selected - 1));
  }
  if (
    event.key === "ArrowRight" ||
    event.key === "ArrowDown" ||
    event.key === "j"
  ) {
    event.preventDefault();
    pick(Math.min(last, selected + 1));
  }
}
