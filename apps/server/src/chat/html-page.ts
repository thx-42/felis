import { defaultLocale, type HtmlCard } from "@felis/shared";
import { eq } from "drizzle-orm";
import type { Database } from "../db/database.ts";
import { message } from "../db/schema.ts";
import { AppError } from "../errors.ts";
import { translate } from "../i18n/i18n.ts";
import { readCard } from "./card.ts";
import { threadMember } from "./threads.ts";

const cdn = "https://cdn.jsdelivr.net";

/**
 * A generated page runs scripts but reaches nothing: no network but the CDN's
 * scripts and styles, an opaque origin, framed by felis only (D-047).
 */
export const pagePolicy = [
  "sandbox allow-scripts",
  "default-src 'none'",
  `script-src 'unsafe-inline' 'unsafe-eval' ${cdn}`,
  `style-src 'unsafe-inline' ${cdn}`,
  `font-src data: ${cdn}`,
  "img-src https: data: blob:",
  "media-src https: data: blob:",
  "connect-src 'none'",
  "form-action 'none'",
  "base-uri 'none'",
  "frame-ancestors 'self'",
].join("; ");

// The bridge: `felis.send(text)`, the page's height, the app's theme.
const bridge = `(() => {
  const post = (data) => parent.postMessage(data, "*");
  window.felis = Object.freeze({
    send: (text) => post({ felis: "send", text: String(text) }),
  });
  const height = () => {
    const body = document.body;
    if (!body) return;
    const box = Math.max(
      body.scrollHeight,
      body.getBoundingClientRect().height,
    );
    post({ felis: "height", height: box });
  };
  const watch = () => {
    if (!document.body) return;
    height();
    new ResizeObserver(height).observe(document.body);
  };
  addEventListener("message", (event) => {
    if (event.source !== parent || event.data?.felis !== "theme") return;
    for (const [name, value] of Object.entries(event.data.vars ?? {})) {
      document.documentElement.style.setProperty(name, String(value));
    }
  });
  if (document.readyState === "loading") {
    addEventListener("DOMContentLoaded", watch, { once: true });
  } else {
    watch();
  }
})();`;

const base =
  "html{color-scheme:light dark}body{margin:0;padding:8px;background:var(--surface);color:var(--ink);font:15px/1.5 var(--font-text,system-ui)}";

/** The whole document of a page: our bridge and base style, then the agent's body. */
export function pageDocument(card: HtmlCard): string {
  const fallback = translate(defaultLocale, "chat:cards.defaultPage");
  const title = (card.title ?? fallback).replace(/[<&]/g, "");
  return `<!doctype html><html lang="${defaultLocale}"><head><meta charset="utf-8"><title>${title}</title><style>${base}</style><script>${bridge}</script></head><body>${card.html}</body></html>`;
}

/** The page a message shows, for a member of its thread. */
export function loadPage(
  db: Database,
  input: { userId: string; messageId: string },
): HtmlCard {
  const row = db
    .select({ threadId: message.threadId, card: message.card })
    .from(message)
    .where(eq(message.id, input.messageId))
    .get();
  if (!row) throw new AppError("NOT_FOUND", "chat:errors.messageNotFound");
  threadMember(db, input.userId, row.threadId);
  const card = readCard(row.card);
  if (card?.kind !== "html") {
    throw new AppError("NOT_FOUND", "chat:errors.noPage");
  }
  return card;
}
