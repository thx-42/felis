import {
  Agent,
  type ClientRequest,
  type IncomingMessage,
  type ServerResponse,
} from "node:http";
import type { Duplex } from "node:stream";
import { parse as parseCookies } from "hono/utils/cookie";
import { createProxyServer, type ProxyServer } from "http-proxy-3";
import type { Logger } from "pino";
import { translate } from "../i18n/i18n.ts";
import type { PreviewAccess, PreviewTarget } from "./preview-access.ts";
import { createPreviewAssets } from "./preview-assets.ts";
import { localeOf, relayResponse, unreachable } from "./preview-relay.ts";
import { openTunnel, type TunnelDeps } from "./tunnel.ts";

export const PREVIEW_COOKIE = "felis_preview";

export type PreviewProxyDeps = TunnelDeps & {
  access: PreviewAccess;
  /** felis's own origin: the only page allowed to frame a preview. */
  origin: URL;
  logger: Logger;
};

/** The project's connections, through tunnels: one pool per label. */
class TunnelAgent extends Agent {
  readonly #deps: TunnelDeps;
  readonly #target: PreviewTarget;

  constructor(deps: TunnelDeps, target: PreviewTarget) {
    super({ keepAlive: true, maxSockets: 6 });
    this.#deps = deps;
    this.#target = target;
  }

  override createConnection(): Duplex {
    return openTunnel(this.#deps, this.#target);
  }
}

function secretOf(request: IncomingMessage): string | undefined {
  const header = request.headers.cookie;
  return header === undefined
    ? undefined
    : parseCookies(header)[PREVIEW_COOKIE];
}

/** Our own cookie never reaches the project; its own cookies do. */
function withoutOurCookie(request: IncomingMessage): void {
  const header = request.headers.cookie;
  if (header === undefined) return;
  const kept = header
    .split(";")
    .filter((part) => part.trim().split("=")[0] !== PREVIEW_COOKIE)
    .join(";")
    .trim();
  if (kept === "") delete request.headers.cookie;
  else request.headers.cookie = kept;
}

function refuse(request: IncomingMessage, response: ServerResponse): void {
  response.writeHead(403, { "content-type": "text/plain; charset=utf-8" });
  response.end(translate(localeOf(request), "projects:preview.expired"));
}

/** A relative place in the same preview, so `/__felis/enter` cannot send elsewhere. */
function localPath(value: string | null): string {
  if (value === null || !value.startsWith("/") || value.includes("\\")) {
    return "/";
  }
  const base = "http://preview.local";
  try {
    const url = new URL(value, base);
    return url.origin === base
      ? `${url.pathname}${url.search}${url.hash}`
      : "/";
  } catch {
    // A malformed address names no place of this preview.
    return "/";
  }
}

/** The dev server sees itself asked from its own address (Vite refuses unknown hosts). */
function fromItself(proxyRequest: ClientRequest, target: unknown): void {
  if (proxyRequest.getHeader("origin") !== undefined) {
    proxyRequest.setHeader("origin", new URL(String(target)).origin);
  }
}

function wire(proxy: ProxyServer, deps: PreviewProxyDeps): void {
  proxy.on("proxyReq", (proxyRequest, _request, _response, options) => {
    fromItself(proxyRequest, options.target);
    proxyRequest.setHeader("accept-encoding", "identity");
  });
  proxy.on("proxyReqWs", (proxyRequest, _request, _socket, options) => {
    fromItself(proxyRequest, options.target);
  });
  proxy.on("proxyRes", (proxyResponse, request, response) => {
    relayResponse(proxyResponse, request, response, deps);
  });
  proxy.on("error", (error, request, response) => {
    deps.logger.warn(
      { err: error, url: request.url },
      "Preview request failed",
    );
    if ("writeHead" in response && !response.headersSent) {
      response.writeHead(502, { "content-type": "text/plain; charset=utf-8" });
      response.end(unreachable(request));
    } else {
      response.destroy();
    }
  });
}

/** `/__felis/enter?t=…`: trades a one-minute token for this preview's cookie. */
function enter(
  deps: PreviewProxyDeps,
  label: string,
  request: IncomingMessage,
  response: ServerResponse,
): void {
  const url = new URL(request.url ?? "/", "http://preview");
  const token = url.searchParams.get("t");
  const secret = token === null ? undefined : deps.access.enter(label, token);
  if (secret === undefined) {
    refuse(request, response);
    return;
  }
  const flags =
    deps.origin.protocol === "https:"
      ? "; Secure; SameSite=None; Partitioned"
      : "; SameSite=Lax";
  response.writeHead(302, {
    location: localPath(url.searchParams.get("to")),
    "set-cookie": `${PREVIEW_COOKIE}=${secret}; Path=/; HttpOnly${flags}`,
  });
  response.end();
}

export function createPreviewProxy(deps: PreviewProxyDeps) {
  const proxy = createProxyServer({ xfwd: false });
  wire(proxy, deps);
  const agents = new Map<string, { agent: TunnelAgent; to: string }>();
  const assets = createPreviewAssets(deps.origin);

  const optionsOf = (label: string, target: PreviewTarget) => {
    // The project may have moved to another machine since.
    const to = JSON.stringify(target);
    let known = agents.get(label);
    if (known?.to !== to) {
      known?.agent.destroy();
      known = { agent: new TunnelAgent(deps, target), to };
      agents.set(label, known);
    }
    return {
      target: `http://localhost:${target.port}`,
      agent: known.agent,
      changeOrigin: true,
    };
  };
  const targetOf = (label: string, request: IncomingMessage) => {
    const secret = secretOf(request);
    return secret === undefined
      ? undefined
      : deps.access.targetOf(label, secret);
  };

  return {
    web(
      label: string,
      request: IncomingMessage,
      response: ServerResponse,
    ): void {
      const path = (request.url ?? "/").split("?")[0] ?? "/";
      if (path === "/__felis/enter") {
        enter(deps, label, request, response);
        return;
      }
      const target = targetOf(label, request);
      if (target === undefined) {
        refuse(request, response);
        return;
      }
      if (assets.serve(path, response)) return;
      withoutOurCookie(request);
      proxy.web(request, response, {
        ...optionsOf(label, target),
        selfHandleResponse: true,
      });
    },
    upgrade(
      label: string,
      request: IncomingMessage,
      socket: Duplex,
      head: Buffer,
    ): void {
      const target = targetOf(label, request);
      if (target === undefined) {
        socket.end("HTTP/1.1 403 Forbidden\r\n\r\n");
        return;
      }
      withoutOurCookie(request);
      proxy.ws(request, socket, head, optionsOf(label, target));
    },
  };
}

export type PreviewProxy = ReturnType<typeof createPreviewProxy>;
