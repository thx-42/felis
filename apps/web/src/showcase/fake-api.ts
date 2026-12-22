import { announceBlocked } from "./notice.tsx";

type Handler = (url: URL, init?: RequestInit) => unknown;
const routes: [RegExp, Handler][] = [];
/** Requests nothing answers, for whoever fills the fixtures: read `window.felisShowcaseMissing`. */
export const missing: string[] = [];
Object.assign(window, { felisShowcaseMissing: missing });
const writes = new Set(["POST", "PUT", "PATCH", "DELETE"]);

export function on(pattern: RegExp, handler: Handler): void {
  routes.push([pattern, handler]);
}

/** The live event stream has nothing to say in the showcase: it stays open and quiet. */
const sources = new Set<QuietEventSource>();

/** Lets a fixture announce something, as the server would on the event stream. */
export function emitEvent(event: object): void {
  const data = JSON.stringify(event);
  for (const source of sources) source.onmessage?.({ data });
}

class QuietEventSource extends EventTarget {
  constructor() {
    super();
    sources.add(this);
  }
  static readonly CONNECTING = 0;
  static readonly OPEN = 1;
  static readonly CLOSED = 2;
  readonly readyState = QuietEventSource.OPEN;
  onopen: (() => void) | null = null;
  onerror: (() => void) | null = null;
  onmessage: ((event: { data: string }) => void) | null = null;
  close(): void {
    sources.delete(this);
  }
}

/** Answers the app's own API from fixtures, so that the real pages run with no server. */
export function installFakeApi(): void {
  window.EventSource = QuietEventSource as unknown as typeof EventSource;
  const answer = async (
    input: RequestInfo | URL,
    init?: RequestInit,
  ): Promise<Response> => {
    const url = new URL(
      typeof input === "string"
        ? input
        : input instanceof URL
          ? input.href
          : input.url,
      location.href,
    );
    const path = url.pathname;
    for (const [pattern, handler] of routes) {
      if (pattern.test(path)) {
        const body = handler(url, init);
        if (body instanceof Response) return body;
        return new Response(JSON.stringify(body), {
          status: 200,
          headers: { "content-type": "application/json" },
        });
      }
    }
    const method = (init?.method ?? "GET").toUpperCase();
    missing.push(`${method} ${path}${url.search}`);
    if (writes.has(method)) announceBlocked();
    return new Response(
      JSON.stringify({ code: "NOT_FOUND", message: "not in the showcase" }),
      { status: 404, headers: { "content-type": "application/json" } },
    );
  };
  Object.assign(window, { felisShowcaseFetch: answer });
}
