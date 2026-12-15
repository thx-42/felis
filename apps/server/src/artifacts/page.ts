import { cdnHosts, fontHosts } from "./script-check.ts";

/** Where an artifact's scripts, styles, data and pictures may come from (D-120). */
const cdns = cdnHosts.map((host) => `https://${host}`);

/**
 * An artifact runs scripts in an opaque origin: no cookies, no felis API,
 * no network but the CDNs and its own files, framed by felis only. The
 * CDNs serve data and textures too: a script from them could already reach
 * them, so this opens no new way out (D-125). A design's board also reads
 * its fonts' files, to put them in its PNG export (D-135).
 */
export function filesPolicy(prefix: string, design = false): string {
  const own = [prefix, ...cdns].join(" ");
  const fonts = design ? fontHosts.map((host) => ` https://${host}`) : [];
  return [
    "sandbox allow-scripts allow-forms allow-modals allow-downloads allow-popups allow-popups-to-escape-sandbox",
    "default-src 'none'",
    `script-src 'unsafe-inline' 'unsafe-eval' ${own}`,
    `style-src 'unsafe-inline' ${own} https://fonts.googleapis.com`,
    `font-src data: ${own} https://fonts.gstatic.com`,
    `img-src data: blob: ${own}`,
    `media-src data: blob: ${own}`,
    `connect-src ${own}${fonts.join("")}`,
    `worker-src blob: ${own}`,
    "form-action 'none'",
    "base-uri 'none'",
    "frame-ancestors 'self'",
  ].join("; ");
}

function scriptJson(value: string): string {
  return JSON.stringify(value).replace(/</g, "\\u003c");
}

/**
 * The bridge to the frame around the page: `felis.storage`, `.shared`
 * beside it, `felis.ask` (D-124), the viewer's theme as `data-theme`, and
 * what goes wrong in the page (D-125). Opened alone, outside felis, its
 * calls fail at once instead of waiting forever. Every message carries the
 * capability of this page's token, and only felis's origin is answered.
 */
const bridge = `(() => {
  const bridgeToken = "__FELIS_TOKEN__";
  const parentOrigin = "__FELIS_ORIGIN__";
  const framed = window.parent !== window;
  const waiting = new Map();
  let last = 0;
  const call = (method, args) => new Promise((resolve, reject) => {
    if (!framed) return reject(new Error("felis is not around this page"));
    last += 1;
    waiting.set(last, { resolve, reject });
    parent.postMessage(
      { felis: "call", token: bridgeToken, id: last, method, args },
      parentOrigin,
    );
  });
  addEventListener("message", (event) => {
    if (!framed || event.source !== parent || event.origin !== parentOrigin) return;
    const data = event.data || {};
    if (data.token !== bridgeToken) return;
    if (data.felis === "theme") {
      document.documentElement.dataset.theme = String(data.theme);
    }
    if (data.felis !== "reply") return;
    const pending = waiting.get(data.id);
    if (!pending) return;
    waiting.delete(data.id);
    if (data.error) pending.reject(new Error(String(data.error)));
    else pending.resolve(data.value);
  });
  const scope = (name) => Object.freeze({
    get: (key) => call("storage.get", { scope: name, key: String(key) }),
    set: (key, value) => call("storage.set", { scope: name, key: String(key), value }),
    delete: (key) => call("storage.delete", { scope: name, key: String(key) }),
    list: (prefix = "") => call("storage.list", { scope: name, prefix: String(prefix) }),
  });
  // What goes wrong in the page is told to the frame, for a human to see
  // and hand to the agent (D-125).
  let told = 0;
  const tell = (kind, detail) => {
    if (!framed || told >= 10) return;
    told += 1;
    parent.postMessage(
      {
        felis: "problem",
        token: bridgeToken,
        kind,
        detail: String(detail).slice(0, 500),
      },
      parentOrigin,
    );
  };
  addEventListener("error", (event) => {
    if (event.message) {
      const file = event.filename ? event.filename.split("/").pop() : "";
      tell("error", event.message + (file ? " (" + file + ":" + event.lineno + ")" : ""));
    } else if (event.target && event.target !== window) {
      tell("load", event.target.src || event.target.href || event.target.tagName);
    }
  }, true);
  addEventListener("unhandledrejection", (event) => {
    const reason = event.reason;
    tell("error", reason instanceof Error ? reason.message : reason);
  });
  addEventListener("securitypolicyviolation", (event) => {
    tell("policy", event.blockedURI + " (" + event.effectiveDirective + ")");
  });
  window.felis = Object.freeze({
    storage: Object.freeze({ ...scope("me"), shared: scope("shared") }),
    ask: (prompt) => call("ask", { prompt: String(prompt) }),
    // felis.api.addTask(input): a function of the app's own server (D-235).
    api: new Proxy({}, {
      get: (_, name) => typeof name === "string" && name !== "then"
        ? (input) => call("api", { key: name, value: input === undefined ? null : JSON.parse(JSON.stringify(input)) })
        : undefined,
    }),
  });
})();`;

/** The page with the bridge first, before any of its own scripts. */
export function withBridge(
  html: string,
  token: string,
  origin: string,
): string {
  const script = bridge
    .replace('"__FELIS_TOKEN__"', scriptJson(token))
    .replace('"__FELIS_ORIGIN__"', scriptJson(origin));
  const tag = `<script>${script}</script>`;
  const head = /<head(\s[^>]*)?>/i.exec(html);
  if (head) {
    const end = head.index + head[0].length;
    return `${html.slice(0, end)}${tag}${html.slice(end)}`;
  }
  const doctype = /^\s*<!doctype[^>]*>/i.exec(html);
  const end = doctype ? doctype[0].length : 0;
  return `${html.slice(0, end)}${tag}${html.slice(end)}`;
}
