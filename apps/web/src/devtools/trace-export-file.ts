import type { DevtoolsTrace, Locale } from "@felis/shared";
import { currentLocale, i18n } from "../i18n/i18n.ts";
import { entrySource, entryTitle, problemText } from "./trace-labels.ts";
import { buildTrace, type TracePoint } from "./trace-model.ts";
import {
  formatClock,
  formatDateTime,
  formatDuration,
  formatNumber,
  formatPercent,
} from "./use-trace.ts";

export type ExportFormat = "txt" | "json";

export type ExportOptions = {
  windowTokens: number;
  upTo?: number | undefined;
  problemsOnly?: boolean | undefined;
  locale?: Locale | undefined;
  now?: number | undefined;
};

function unique(values: readonly string[]): string[] {
  const out: string[] = [];
  for (const value of values) if (!out.includes(value)) out.push(value);
  return out;
}

function headerLines(
  trace: DevtoolsTrace,
  count: number,
  options: ExportOptions,
  locale: Locale,
): string[] {
  const t = i18n.getFixedT(locale, "devtools");
  const runs = trace.runs;
  const agents = unique(runs.map((run) => `@${run.agent}`)).join(", ");
  const models = unique(runs.map((run) => run.model)).join(", ");
  const providers = unique(runs.map((run) => run.provider)).join(", ");
  const entries = options.problemsOnly
    ? t("export.entriesProblems", { count: formatNumber(count, locale) })
    : options.upTo === undefined
      ? t("export.entries", { count: formatNumber(count, locale) })
      : t("export.entriesUpTo", {
          count: formatNumber(count, locale),
          index: options.upTo,
        });
  return [
    t("export.fileTitle"),
    t("export.conversation", {
      title: trace.title,
      channel: trace.channel ?? t("export.channelNone"),
    }),
    t("export.agent", {
      agents: agents || "—",
      models: models || "—",
      providers: providers || "—",
      window: formatNumber(options.windowTokens, locale),
    }),
    t("export.version", {
      version: trace.version,
      date: formatDateTime(options.now ?? Date.now(), locale),
    }),
    `${entries} · ${t("export.secrets")}`,
    "=".repeat(78),
  ];
}

function pointTokens(point: TracePoint, locale: Locale): string {
  const t = i18n.getFixedT(locale, "devtools");
  const entry = point.entry;
  if (entry.type === "REQUEST") {
    const input = entry.inputTokens ?? point.total;
    const cache =
      entry.cachedInputTokens === null
        ? "—"
        : formatNumber(entry.cachedInputTokens, locale);
    return t("export.requestTokens", {
      input: formatNumber(input, locale),
      cache,
      output: formatNumber(entry.outputTokens ?? 0, locale),
    });
  }
  if (entry.tokens === null) return "";
  return t("export.tokensAdded", {
    tokens: formatNumber(entry.tokens, locale),
  });
}

function pointBlock(
  point: TracePoint,
  options: ExportOptions,
  locale: Locale,
): string {
  const t = i18n.getFixedT(locale, "devtools");
  const entry = point.entry;
  const tokens = pointTokens(point, locale);
  const duration = formatDuration(entry.durationMs, locale);
  const context = t("export.context", {
    tokens: formatNumber(point.total, locale),
    percent: formatPercent(point.total, options.windowTokens, locale),
  });
  const notes = [
    entry.type === "REQUEST" && entry.prefixHash
      ? t("export.prefixHash", { hash: entry.prefixHash })
      : "",
    // Older traces had every piece in SYSTEM.
    entry.type === "CONTEXT" && entry.inSystem === false
      ? t("export.contextInMessages")
      : "",
    entry.type === "CONTEXT" && entry.inSystem !== false
      ? t("export.contextInSystem")
      : "",
  ]
    .filter(Boolean)
    .join("  ");
  const head = `[#${String(point.index).padStart(2, "0")} ${formatClock(entry.at, locale)}] ${entry.type.padEnd(8)} ${entrySource(entry, locale)}  ${tokens}${duration ? `  ${duration}` : ""}  ${context}${notes ? `  ${notes}` : ""}`;
  let block = `\n${head}\n  ${entryTitle(entry, locale)}\n`;
  for (const issue of point.issues) {
    block += `  ! ${problemText(issue, locale)}\n`;
  }
  if (entry.content) {
    const lines = entry.content.split("\n").map((line) => `  | ${line}`);
    block += `${lines.join("\n")}\n`;
  } else if (
    // A request's raw response repeats its THINK and CALL entries.
    entry.type !== "REQUEST" &&
    entry.raw !== null &&
    entry.raw !== undefined
  ) {
    block += `  | ${JSON.stringify(entry.raw)}\n`;
  }
  return block;
}

export function exportText(
  trace: DevtoolsTrace,
  options: ExportOptions,
): string {
  const locale = options.locale ?? currentLocale();
  const model = buildTrace(trace, options.windowTokens);
  const limit =
    options.upTo === undefined
      ? model.points.length
      : Math.max(0, options.upTo + 1);
  const points = model.points
    .slice(0, limit)
    .filter((point) => !options.problemsOnly || point.issues.length > 0);
  const header = headerLines(trace, points.length, options, locale).join("\n");
  const body = points
    .map((point) => pointBlock(point, options, locale))
    .join("");
  return `${header}\n${body}`;
}

export function exportJson(
  trace: DevtoolsTrace,
  options: ExportOptions,
): string {
  const limit =
    options.upTo === undefined ? trace.entries.length : options.upTo + 1;
  const problems = options.problemsOnly
    ? new Set(
        buildTrace(trace, options.windowTokens)
          .points.filter((point) => point.issues.length > 0)
          .map((point) => point.index),
      )
    : null;
  const entries = trace.entries.filter(
    (_, index) => index < limit && (problems === null || problems.has(index)),
  );
  return JSON.stringify({ ...trace, entries }, null, 2);
}
