type Handler = (url: URL, init?: RequestInit) => unknown;
const routes: [RegExp, Handler][] = [];
/** Requests nothing answers, for whoever fills the fixtures: read `window.felisShowcaseMissing`. */
export const missing: string[] = [];
Object.assign(window, { felisShowcaseMissing: missing });

export function on(pattern: RegExp, handler: Handler): void {
  routes.push([pattern, handler]);
}

/** Answers the app's own API from fixtures, so that the real pages run with no server. */
export function installFakeApi(): void {
  window.fetch = async (input, init) => {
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
        return new Response(JSON.stringify(body), {
          status: 200,
          headers: { "content-type": "application/json" },
        });
      }
    }
    missing.push(`${init?.method ?? "GET"} ${path}${url.search}`);
    return new Response(
      JSON.stringify({ code: "NOT_FOUND", message: "not in the showcase" }),
      { status: 404, headers: { "content-type": "application/json" } },
    );
  };
}
