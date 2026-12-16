import type { Locale } from "@felis/shared";
import { z } from "zod";
import { AppError } from "../errors.ts";
import { perLocale, type TextKey, translate } from "../i18n/i18n.ts";
import { workspaceLocale } from "../i18n/workspace-locale.ts";
import { authorize } from "../permissions/authorize.ts";
import type { WebResult } from "./search-providers.ts";
import { fetchPage } from "./web-fetch.ts";
import { searchWeb, type WebSearchDeps } from "./web-search.ts";

export const webToolNames = ["web_search", "web_fetch"];

/** Every agent has them, with or without a computer (D-275). */
const webSpecs = perLocale((locale: Locale) => {
  const say = (key: TextKey) => translate(locale, key);
  return {
    web_search: {
      description: say("runs:tools.webSearch"),
      inputSchema: z.object({
        query: z
          .string()
          .trim()
          .min(1)
          .max(400)
          .describe(say("runs:tools.webQuery")),
      }),
    },
    web_fetch: {
      description: say("runs:tools.webFetch"),
      inputSchema: z.object({
        url: z
          .string()
          .trim()
          .min(1)
          .max(2000)
          .describe(say("runs:tools.webUrl")),
      }),
    },
  };
});

export function webToolSpecs(locale: Locale) {
  return webSpecs[locale];
}

const searchInput = z.object({ query: z.string().trim().min(1).max(400) });
const fetchInput = z.object({ url: z.string().trim().min(1).max(2000) });

function resultText(result: WebResult): string {
  const head = `## ${result.title ?? result.url}\n${result.url}`;
  const date = result.published ? `\n${result.published}` : "";
  const body = result.content ? `\n\n${result.content}` : "";
  return `${head}${date}${body}`;
}

type Where = WebSearchDeps & { workspaceId: string; agentMemberId: string };
type Answer = { text: string; failed: boolean; display?: string };

async function search(
  where: Where,
  input: unknown,
  locale: Locale,
): Promise<Answer> {
  const { query } = searchInput.parse(input);
  const { results } = await searchWeb(where, {
    workspaceId: where.workspaceId,
    query,
  });
  if (results.length === 0) {
    return { text: translate(locale, "runs:web.noResults"), failed: false };
  }
  return {
    text: results.map(resultText).join("\n\n---\n\n"),
    failed: false,
    display: results
      .map((result) => `${result.title ?? ""} ${result.url}`.trim())
      .join("\n"),
  };
}

async function read(input: unknown, locale: Locale): Promise<Answer> {
  const { url } = fetchInput.parse(input);
  const page = await fetchPage(url);
  const title = page.title
    ? `# ${page.title}\n${page.url}\n\n`
    : `${page.url}\n\n`;
  const tail = page.truncated
    ? `\n\n[${translate(locale, "runs:web.truncated")}]`
    : "";
  return { text: `${title}${page.markdown}${tail}`, failed: false };
}

/** Searching the web or reading a page: it changes nothing here. */
export async function webTool(
  where: Where,
  name: string,
  input: unknown,
): Promise<Answer> {
  const locale = workspaceLocale(where.db, where.workspaceId);
  const verdict = authorize({
    actorMemberId: where.agentMemberId,
    targetMemberId: where.agentMemberId,
    action: name === "web_search" ? "web.search" : "web.fetch",
  });
  if (verdict !== "allow") {
    return {
      text: translate(locale, "runs:model.refusedByRule"),
      failed: true,
    };
  }
  try {
    return name === "web_search"
      ? await search(where, input, locale)
      : await read(input, locale);
  } catch (error) {
    if (error instanceof AppError)
      return { text: error.messageIn(locale), failed: true };
    if (error instanceof z.ZodError) {
      return { text: translate(locale, "runs:web.badInput"), failed: true };
    }
    throw error;
  }
}
