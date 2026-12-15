import type { IncomingMessage, ServerResponse } from "node:http";
import { toLocale } from "@felis/shared";
import type { Logger } from "pino";
import { translate } from "../i18n/i18n.ts";
import { injectBridge, isHtml } from "./inject-bridge.ts";

export function localeOf(request: IncomingMessage) {
  return toLocale(request.headers["accept-language"]?.split(",")[0]);
}

export function unreachable(request: IncomingMessage): string {
  return translate(localeOf(request), "projects:preview.unreachable");
}

/** A preview's cookie may not carry a Domain that reaches felis's own host. */
function withoutCookieDomain(cookie: string): string {
  return cookie.replace(/;\s*domain\s*=[^;]*/gi, "");
}

/** HTML pages larger than this pass through without the bridge injected. */
const maxHtmlBytes = 5 * 1024 * 1024;

function relayedHeaders(upstream: IncomingMessage, origin: URL) {
  const headers = { ...upstream.headers };
  delete headers["x-frame-options"];
  const location = headers.location;
  if (location !== undefined) {
    headers.location = location.replace(
      /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?/,
      "",
    );
  }
  const cookies = headers["set-cookie"];
  if (cookies !== undefined) {
    headers["set-cookie"] = cookies.map(withoutCookieDomain);
  }
  const frame = `frame-ancestors ${origin.origin}`;
  const policies = headers["content-security-policy"];
  headers["content-security-policy"] =
    policies === undefined ? frame : `${policies}, ${frame}`;
  return headers;
}

function failResponse(
  error: Error,
  request: IncomingMessage,
  response: ServerResponse,
  logger: Logger,
): void {
  logger.warn({ err: error, url: request.url }, "Preview response failed");
  if (!response.headersSent) {
    response.writeHead(502, { "content-type": "text/plain; charset=utf-8" });
    response.end(unreachable(request));
  } else {
    response.destroy();
  }
}

/**
 * Passes a response on: HTML gets the bridge, absolute redirects to the dev
 * server become relative, and only felis may frame the page.
 */
export function relayResponse(
  upstream: IncomingMessage,
  request: IncomingMessage,
  response: ServerResponse,
  deps: { origin: URL; logger: Logger },
): void {
  const headers = relayedHeaders(upstream, deps.origin);
  upstream.on("error", (error: Error) =>
    failResponse(error, request, response, deps.logger),
  );
  if (!isHtml(headers["content-type"])) {
    response.writeHead(upstream.statusCode ?? 502, headers);
    upstream.pipe(response);
    return;
  }
  const chunks: Buffer[] = [];
  let size = 0;
  let done = false;
  function passThrough(current: Buffer): void {
    upstream.off("data", onData);
    upstream.off("end", onEnd);
    response.writeHead(upstream.statusCode ?? 502, headers);
    for (const chunk of chunks) response.write(chunk);
    chunks.length = 0;
    response.write(current);
    upstream.pipe(response);
  }
  function onData(chunk: Buffer): void {
    if (done) return;
    size += chunk.length;
    if (size > maxHtmlBytes) {
      done = true;
      passThrough(chunk);
      return;
    }
    chunks.push(chunk);
  }
  function onEnd(): void {
    if (done) return;
    done = true;
    const body = Buffer.from(
      injectBridge(Buffer.concat(chunks).toString("utf8")),
    );
    delete headers["transfer-encoding"];
    headers["content-length"] = String(body.length);
    response.writeHead(upstream.statusCode ?? 502, headers);
    response.end(body);
  }
  upstream.on("data", onData);
  upstream.on("end", onEnd);
}
