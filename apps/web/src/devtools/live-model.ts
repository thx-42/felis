import type { LivePhase, LiveRun, Locale } from "@felis/shared";
import { currentLocale } from "../i18n/i18n.ts";

/** The phase shown for a run: a running tool takes precedence over the model phase. */
export function phaseKey(run: LiveRun): LivePhase {
  return run.tool === null ? run.phase : "tool";
}

export function formatSeconds(
  seconds: number,
  locale: Locale = currentLocale(),
): string {
  return new Intl.NumberFormat(locale, {
    style: "unit",
    unit: "second",
    unitDisplay: "short",
    maximumFractionDigits: 1,
  }).format(Math.max(0, seconds));
}

export function elapsedSeconds(
  from: number,
  now: number,
  locale: Locale = currentLocale(),
): string {
  return formatSeconds((now - from) / 1000, locale);
}

export function firstTokenSeconds(run: LiveRun): number | null {
  if (run.firstTokenAt === null) return null;
  return Math.max(0, (run.firstTokenAt - run.stepStartedAt) / 1000);
}

export function speedSample(
  previous: { at: number; tokens: number },
  next: { at: number; tokens: number },
): number {
  const seconds = (next.at - previous.at) / 1000;
  if (seconds <= 0) return 0;
  return Math.max(0, (next.tokens - previous.tokens) / seconds);
}

export function pickRun(
  runs: LiveRun[],
  selected: string | null,
): LiveRun | undefined {
  if (runs.length === 0) return undefined;
  return runs.find((run) => run.runId === selected) ?? runs[0];
}
