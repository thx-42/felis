import type { EventEmitter } from "node:events";
import type { IncomingMessage, ServerResponse } from "node:http";
import type { Duplex } from "node:stream";
import { and, eq } from "drizzle-orm";
import type { Database } from "../db/database.ts";
import { project } from "../db/project-schema.ts";
import { member } from "../db/schema.ts";
import { AppError } from "../errors.ts";
import { createPreviewAccess, type PreviewTarget } from "./preview-access.ts";
import { previewLabelOf, previewOriginOf } from "./preview-host.ts";
import { createPreviewProxy } from "./preview-proxy.ts";
import type { TunnelDeps } from "./tunnel.ts";

type Listener = (...args: unknown[]) => void;

/**
 * Sends a preview's requests and upgrades to the proxy, before Hono and its
 * WebSockets see them; everything else goes on to the listeners already there.
 */
function routeByHost(
  server: EventEmitter,
  labelOf: (request: IncomingMessage) => string | undefined,
  proxy: ReturnType<typeof createPreviewProxy>,
): void {
  const requests = server.listeners("request") as Listener[];
  const upgrades = server.listeners("upgrade") as Listener[];
  server.removeAllListeners("request");
  server.removeAllListeners("upgrade");
  server.on("request", (request: IncomingMessage, response: ServerResponse) => {
    const label = labelOf(request);
    if (label !== undefined) return proxy.web(label, request, response);
    for (const listener of requests) listener.call(server, request, response);
  });
  server.on(
    "upgrade",
    (request: IncomingMessage, socket: Duplex, head: Buffer) => {
      const label = labelOf(request);
      if (label !== undefined)
        return proxy.upgrade(label, request, socket, head);
      for (const listener of upgrades)
        listener.call(server, request, socket, head);
    },
  );
}

/** Whether the person still belongs to the workspace, and the project exists. */
export function previewTargetAllowed(
  db: Database,
  target: PreviewTarget,
): boolean {
  const inside = db
    .select({ id: member.id })
    .from(member)
    .where(
      and(
        eq(member.userId, target.userId),
        eq(member.workspaceId, target.workspaceId),
      ),
    )
    .get();
  if (!inside) return false;
  const found = db
    .select({ id: project.id })
    .from(project)
    .where(
      and(
        eq(project.id, target.projectId),
        eq(project.workspaceId, target.workspaceId),
      ),
    )
    .get();
  return found !== undefined;
}

/**
 * A project's preview (D-170): its own origin, `p-<label>.<domain>`, relayed
 * to a port of the project. Without a domain, opening one is refused.
 */
export function createPreview(
  deps: TunnelDeps & {
    db: Database;
    origin: URL;
    domain: string | undefined;
    /** Where previews are served when it differs from felis's (dev: Vite). */
    port: number | undefined;
  },
) {
  const access = createPreviewAccess({
    allowed: (target) => previewTargetAllowed(deps.db, target),
  });
  const proxy = createPreviewProxy({ ...deps, access });
  const publicOrigin = new URL(deps.origin);
  if (deps.port !== undefined) publicOrigin.port = String(deps.port);
  const { domain } = deps;
  return {
    /** The address that lets this person in, for one minute. */
    open(target: PreviewTarget): { url: string; origin: string } {
      if (domain === undefined) {
        throw new AppError(
          "PREVIEW_UNAVAILABLE",
          "projects:errors.previewUnavailable",
        );
      }
      const { label, enterToken } = access.open(target);
      const origin = previewOriginOf(publicOrigin.href, domain, label);
      const url = new URL("/__felis/enter", origin);
      url.searchParams.set("t", enterToken);
      return { url: url.href, origin };
    },
    /**
     * What a page of felis's must allow to frame any preview, as a CSP
     * source: `http://*.localhost:8787`. Undefined without a domain.
     */
    frameSource(): string | undefined {
      if (domain === undefined) return undefined;
      const { protocol, port } = publicOrigin;
      return `${protocol}//*.${domain}${port === "" ? "" : `:${port}`}`;
    },
    attach(server: EventEmitter): void {
      if (domain === undefined) return;
      routeByHost(
        server,
        (request) => previewLabelOf(request.headers.host, domain),
        proxy,
      );
    },
  };
}

export type Preview = ReturnType<typeof createPreview>;
