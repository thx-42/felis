import {
  type ContextPieceKind,
  type DevtoolsEntry,
  type Locale,
  oneLine,
} from "@felis/shared";
import { currentLocale, i18n } from "../i18n/i18n.ts";
import { formatCompact, formatNumber } from "./use-trace.ts";

export function excerpt(text: string | null, max = 84): string {
  if (text === null) return "";
  const line = oneLine(text);
  return line.length <= max ? line : `${line.slice(0, max - 1)}…`;
}

const pieces = {
  memories: "pieces.memories",
  roster: "pieces.roster",
  projects: "pieces.projects",
  projectThread: "pieces.projectThread",
  computer: "pieces.computer",
  mcpUnreachable: "pieces.mcpUnreachable",
  skills: "pieces.skills",
} as const satisfies Record<ContextPieceKind, string>;

export function entryTitle(
  entry: DevtoolsEntry,
  locale: Locale = currentLocale(),
): string {
  const t = i18n.getFixedT(locale, "devtools");
  switch (entry.type) {
    case "SYSTEM":
      return t("titles.system", { agent: entry.agent });
    case "TOOLS":
      return t("titles.tools", {
        count: entry.names.length,
        total: formatNumber(entry.names.length, locale),
      });
    case "CONTEXT":
      return t(pieces[entry.piece]);
    case "USER":
      return excerpt(entry.content) || t("titles.user");
    case "AGENT":
      return excerpt(entry.content) || t("titles.agent");
    case "RESPONSE":
      return excerpt(entry.content) || t("titles.response");
    case "REQUEST":
      return t("titles.request", {
        index: entry.index,
        model: entry.model,
      });
    case "THINK":
      return excerpt(entry.content) || t("titles.think");
    case "CALL":
      return entry.summary || t("titles.call", { tool: entry.tool });
    case "AUTH":
      if (entry.verdict === "allow") {
        return t("titles.authAllow", { tool: entry.tool });
      }
      if (entry.verdict === "ask") {
        return t("titles.authAsk", { tool: entry.tool });
      }
      return t("titles.authDeny", { tool: entry.tool });
    case "RESULT":
      return t("titles.result", {
        tool: entry.tool,
        status: statusText(entry.status, locale),
      });
    case "IMAGE":
      return t("titles.image", { mediaType: entry.mediaType });
    case "ERROR":
      return excerpt(entry.content) || t("titles.error");
  }
}

type ToolStatus = "pending" | "running" | "done" | "error" | "denied";

const statuses = {
  pending: "statuses.pending",
  running: "statuses.running",
  done: "statuses.done",
  error: "statuses.error",
  denied: "statuses.denied",
} as const satisfies Record<ToolStatus, string>;

function statusText(status: ToolStatus, locale: Locale): string {
  return i18n.getFixedT(locale, "devtools")(statuses[status]);
}

export function entrySource(
  entry: DevtoolsEntry,
  locale: Locale = currentLocale(),
): string {
  const t = i18n.getFixedT(locale, "devtools");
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
  if (entry.type === "AUTH") return t("sources.authorize");
  if (entry.type === "THINK" || entry.type === "CALL") {
    return t("sources.model");
  }
  return t("sources.felis");
}

export function problemText(
  issue: {
    code: string;
    value?: number | undefined;
    detail?: string | undefined;
  },
  locale: Locale = currentLocale(),
): string {
  const t = i18n.getFixedT(locale, "devtools");
  if (issue.code === "largeResult") {
    return t("problems.largeResult", {
      tokens: formatCompact(issue.value ?? 0, locale),
    });
  }
  if (issue.code === "nearLimit") return t("problems.nearLimit");
  if (issue.code === "authDenied") return t("problems.authDenied");
  if (issue.code === "toolError") return t("problems.toolError");
  if (issue.code === "requestError") {
    return t("problems.requestError", {
      detail: issue.detail ?? "",
    });
  }
  return t("problems.error");
}
