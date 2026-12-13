// What answers at felis's address while felis is replaced (D-237): the page
// says so and comes back by itself. It runs alone, without data nor database.
import { createServer } from "node:http";
import type { Locale, UpdateStep, updatingSchema, z } from "@felis/shared";
import { serve } from "@hono/node-server";
import { Hono } from "hono";
import { html } from "hono/html";
import { translator } from "../i18n/i18n.ts";
import { detectLocale, requestLocale } from "../i18n/request-locale.ts";

const refreshSeconds = 3;

function page(locale: Locale, step: UpdateStep) {
  const t = translator(locale);
  const label =
    step === "backup" ? t("updates:page.backup") : t("updates:page.install");
  return html`<!doctype html>
    <html lang="${locale}">
      <head>
        <meta charset="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <meta http-equiv="refresh" content="${refreshSeconds}" />
        <title>${t("updates:page.title")}</title>
        <style>
          body { margin: 0; min-height: 100vh; display: grid; place-content: center; justify-items: center; gap: 12px; padding: 24px; box-sizing: border-box; text-align: center; background: #0b0b0d; color: #ededef; font: 16px/1.5 system-ui, sans-serif; }
          h1 { margin: 0; font-size: 28px; font-weight: 600; letter-spacing: -0.02em; }
          p { margin: 0; color: #a6a6ae; }
        </style>
      </head>
      <body>
        <h1>${t("updates:page.title")}</h1>
        <p role="status">${label}</p>
        <p>${t("updates:page.hint")}</p>
      </body>
    </html>`;
}

/** Every address answers 503: a client that polls knows felis is not back. */
export function updatingApp(step: () => UpdateStep) {
  const app = new Hono();
  app.use(detectLocale);
  app.use(async (context, next) => {
    await next();
    context.header("retry-after", String(refreshSeconds));
    context.header("cache-control", "no-store");
  });
  app.get("/api/health", (context) =>
    context.json(
      { status: "updating", step: step() } satisfies z.infer<
        typeof updatingSchema
      >,
      503,
    ),
  );
  app.all("*", (context) =>
    context.html(page(requestLocale(context), step()), 503),
  );
  return app;
}

if (import.meta.main) {
  let step: UpdateStep = "backup";
  process.on("SIGUSR2", () => {
    step = "install";
  });
  process.on("SIGTERM", () => process.exit(0));
  serve({
    fetch: updatingApp(() => step).fetch,
    createServer,
    hostname: "0.0.0.0",
    port: 8787,
  });
}
