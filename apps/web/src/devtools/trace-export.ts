import {
  type ContextPieceKind,
  type DevtoolsEntry,
  type DevtoolsTrace,
  type Locale,
  oneLine,
} from "@felis/shared";
import { currentLocale, i18n } from "../i18n/i18n.ts";
import { buildTrace, type TracePoint } from "./trace-model.ts";
import {
  formatClock,
  formatCompact,
  formatDateTime,
  formatDuration,
  formatNumber,
  formatPercent,
} from "./use-trace.ts";

export function excerpt(text: string | null, max = 84): string {
  if (text === null) return "";
  const line = oneLine(text);
  return line.length <= max ? line : `${line.slice(0, max - 1)}…`;
}

const pieces = {
  memories: "devtools:pieces.memories",
  roster: "devtools:pieces.roster",
  projects: "devtools:pieces.projects",
  projectThread: "devtools:pieces.projectThread",
  computer: "devtools:pieces.computer",
  mcpUnreachable: "devtools:pieces.mcpUnreachable",
  skills: "devtools:pieces.skills",
} as const satisfies Record<ContextPieceKind, string>;

export function entryTitle(entry: DevtoolsEntry): string {
  const t = i18n.t;
  const locale = currentLocale();
  switch (entry.type) {
    case "SYSTEM":
      return t("devtools:titles.system", { agent: entry.agent });
    case "TOOLS":
      return t("devtools:titles.tools", {
        count: entry.names.length,
        total: formatNumber(entry.names.length, locale),
      });
    case "CONTEXT":
      return t(pieces[entry.piece]);
    case "USER":
      return excerpt(entry.content) || t("devtools:titles.user");
    case "AGENT":
      return excerpt(entry.content) || t("devtools:titles.agent");
    case "RESPONSE":
      return excerpt(entry.content) || t("devtools:titles.response");
    case "REQUEST":
      return t("devtools:titles.request", {
        index: entry.index,
        model: entry.model,
      });
    case "THINK":
      return excerpt(entry.content) || t("devtools:titles.think");
    case "CALL":
      return entry.summary || t("devtools:titles.call", { tool: entry.tool });
    case "AUTH":
      if (entry.verdict === "allow") {
        return t("devtools:titles.authAllow", { tool: entry.tool });
      }
      if (entry.verdict === "ask") {
        return t("devtools:titles.authAsk", { tool: entry.tool });
      }
      return t("devtools:titles.authDeny", { tool: entry.tool });
    case "RESULT":
      return t("devtools:titles.result", {
        tool: entry.tool,
        status: statusText(entry.status),
      });
    case "IMAGE":
      return t("devtools:titles.image", { mediaType: entry.mediaType });
    case "ERROR":
      return excerpt(entry.content) || t("devtools:titles.error");
  }
}

type ToolStatus = "pending" | "running" | "done" | "error" | "denied";

const statuses = {
  pending: "devtools:statuses.pending",
  running: "devtools:statuses.running",
  done: "devtools:statuses.done",
  error: "devtools:statuses.error",
  denied: "devtools:statuses.denied",
} as const satisfies Record<ToolStatus, string>;

function statusText(status: ToolStatus): string {
  return i18n.t(statuses[status]);
}

export function entrySource(entry: DevtoolsEntry): string {
  const t = i18n.t;
  if (entry.type === "SYSTEM") return entry.agent;
  if (entry.type === "REQUEST") return entry.provider;
  if (entry.type === "RESULT") return entry.tool;
  if (entry.type === "IMAGE") return entry.mediaType;
  if (
    entry.type === "USER" ||
    entry.type === "AGENT" ||
    entry.type === "RESPONSE"
  ) {
    return entry.author.startsWith("@") ? entry.author : `@${entry.author}`;
  }
  if (entry.type === "AUTH") return t("devtools:sources.authorize");
  if (entry.type === "THINK" || entry.type === "CALL") {
    return t("devtools:sources.model");
  }
  return t("devtools:sources.felis");
}

export function problemText(issue: {
  code: string;
  value?: number | undefined;
  detail?: string | undefined;
}): string {
  const t = i18n.t;
  const locale = currentLocale();
  if (issue.code === "largeResult") {
    return t("devtools:problems.largeResult", {
      tokens: formatCompact(issue.value ?? 0, locale),
    });
  }
  if (issue.code === "nearLimit") return t("devtools:problems.nearLimit");
  if (issue.code === "authDenied") return t("devtools:problems.authDenied");
  if (issue.code === "toolError") return t("devtools:problems.toolError");
  if (issue.code === "requestError") {
    return t("devtools:problems.requestError", {
      detail: issue.detail ?? "",
    });
  }
  return t("devtools:problems.error");
}

export type ExportFormat = "txt" | "json";

export type ExportOptions = {
  windowTokens: number;
  upTo?: number | undefined;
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
  const t = i18n.t;
  const runs = trace.runs;
  const agents = unique(runs.map((run) => `@${run.agent}`)).join(", ");
  const models = unique(runs.map((run) => run.model)).join(", ");
  const providers = unique(runs.map((run) => run.provider)).join(", ");
  const entries =
    options.upTo === undefined
      ? t("devtools:export.entries", { count: formatNumber(count, locale) })
      : t("devtools:export.entriesUpTo", {
          count: formatNumber(count, locale),
          index: options.upTo,
        });
  return [
    t("devtools:export.fileTitle"),
    t("devtools:export.conversation", {
      title: trace.title,
      channel: trace.channel ?? t("devtools:export.channelNone"),
    }),
    t("devtools:export.agent", {
      agents: agents || "—",
      models: models || "—",
      providers: providers || "—",
      window: formatNumber(options.windowTokens, locale),
    }),
    t("devtools:export.version", {
      version: trace.version,
      date: formatDateTime(options.now ?? Date.now(), locale),
    }),
    `${entries} · ${t("devtools:export.secrets")}`,
    "=".repeat(78),
  ];
}

function pointTokens(point: TracePoint, locale: Locale): string {
  const entry = point.entry;
  if (entry.type === "REQUEST") {
    const input = entry.inputTokens ?? point.total;
    return i18n.t("devtools:export.requestTokens", {
      input: formatNumber(input, locale),
      cache: formatNumber(entry.cachedInputTokens ?? 0, locale),
      output: formatNumber(entry.outputTokens ?? 0, locale),
    });
  }
  if (entry.tokens === null) return "";
  return i18n.t("devtools:export.tokensAdded", {
    tokens: formatNumber(entry.tokens, locale),
  });
}

function pointBlock(
  point: TracePoint,
  options: ExportOptions,
  locale: Locale,
): string {
  const t = i18n.t;
  const entry = point.entry;
  const tokens = pointTokens(point, locale);
  const duration = formatDuration(entry.durationMs, locale);
  const context = t("devtools:export.context", {
    tokens: formatNumber(point.total, locale),
    percent: formatPercent(point.total, options.windowTokens, locale),
  });
  const head = `[#${String(point.index).padStart(2, "0")} ${formatClock(entry.at, locale)}] ${entry.type.padEnd(8)} ${entrySource(entry)}  ${tokens}${duration ? `  ${duration}` : ""}  ${context}`;
  let block = `\n${head}\n  ${entryTitle(entry)}\n`;
  for (const issue of point.issues) {
    block += `  ! ${problemText(issue)}\n`;
  }
  if (entry.content) {
    const lines = entry.content.split("\n").map((line) => `  | ${line}`);
    block += `${lines.join("\n")}\n`;
  } else if (entry.raw !== null && entry.raw !== undefined) {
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
  const points =
    options.upTo === undefined
      ? model.points
      : model.points.slice(0, Math.max(0, options.upTo + 1));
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
  const entries =
    options.upTo === undefined
      ? trace.entries
      : trace.entries.slice(0, Math.max(0, options.upTo + 1));
  return JSON.stringify({ ...trace, entries }, null, 2);
}

export function exportFileName(title: string, format: ExportFormat): string {
  const slug = oneLine(title)
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return `felis-devtools-${slug || "conversation"}.${format}`;
}
