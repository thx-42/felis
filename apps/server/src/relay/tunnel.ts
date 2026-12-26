import type { IncomingMessage, Server } from "node:http";
import type { Duplex } from "node:stream";
import { TLSSocket } from "node:tls";
import type { RelayIdentity } from "./identity.ts";
import { hashOf, type PhoneKeys, phoneKeyBytes } from "./phone-keys.ts";

const greetingMs = 10_000;
/** Twice what a relay allows one instance: only a hostile one goes further. */
const maxOpen = 256;
const recheckMs = 10_000;
const refusal =
  "HTTP/1.1 401 Unauthorized\r\ncontent-length: 0\r\nconnection: close\r\n\r\n";
/** Only a reverse proxy may say these, and there is none here. */
const proxyHeaders = new Set(["x-forwarded-for", "cf-connecting-ip"]);

/** Where a phone sees this instance, for its requests that came by a tunnel. */
const phonePages = new WeakMap<IncomingMessage, string>();

/**
 * The origin of the pages around what `request` asks for: this instance's own,
 * or the phone's address for it. For what a browser compares with the page's.
 */
export function pageOrigin(
  request: IncomingMessage | undefined,
  own: string,
): string {
  return (request && phonePages.get(request)) ?? own;
}

/**
 * The phone shows the pages on an address of its own, http://localhost:<port>.
 * Here they are this instance's: every origin check then means the same. A
 * site that made its own name lead to that port stays a stranger.
 */
function asOwnRequest(request: IncomingMessage, own: URL): void {
  const host = request.headers.host ?? "";
  const isPhone = /^localhost(:\d+)?$/.test(host);
  const page = `http://${host}`;
  const raw: string[] = [];
  for (let at = 0; at + 1 < request.rawHeaders.length; at += 2) {
    const name = request.rawHeaders[at] ?? "";
    const value = request.rawHeaders[at + 1] ?? "";
    const lower = name.toLowerCase();
    if (proxyHeaders.has(lower)) continue;
    if (isPhone && lower === "host") raw.push(name, own.host);
    else if (isPhone && lower === "origin" && value === page)
      raw.push(name, own.origin);
    else raw.push(name, value);
  }
  request.rawHeaders = raw;
  for (const name of proxyHeaders) delete request.headers[name];
  if (!isPhone) return;
  phonePages.set(request, page);
  request.headers.host = own.host;
  if (request.headers.origin === page) request.headers.origin = own.origin;
}

/**
 * Lets in a phone that says a key of its own. Anything else hears that it is
 * signed out, which is how a phone unlinked meanwhile learns it.
 */
function greet(
  socket: TLSSocket,
  keys: PhoneKeys,
  then: { welcome: (key: string) => void; cut: () => void },
) {
  let heard = Buffer.alloc(0);
  const timer = setTimeout(then.cut, greetingMs);
  socket.once("close", () => clearTimeout(timer));
  const listen = (chunk: Buffer) => {
    heard = Buffer.concat([heard, chunk]);
    if (heard.length < phoneKeyBytes) return;
    socket.off("data", listen);
    const key = hashOf(heard.subarray(0, phoneKeyBytes));
    if (!keys.isLive(key)) {
      // What it still sends is dropped unread; the timer ends a lingerer.
      socket.resume();
      socket.end(refusal);
      return;
    }
    clearTimeout(timer);
    socket.pause();
    then.welcome(key);
    // The request's first bytes often come along with the key.
    socket.unshift(heard.subarray(phoneKeyBytes));
    process.nextTick(() => socket.resume());
  };
  socket.on("data", listen);
}

/**
 * An address for each phone, which no network uses (RFC 4193): attempts to
 * sign in are counted by address, and one phone must not use up the others'.
 * They are counted by /64, so the key fills the first half.
 */
function addressOf(key: string): string {
  const groups = `fd${key.slice(0, 14)}`.match(/.{4}/g) ?? [];
  return `${groups.join(":")}::1`;
}

/** Hands the phones' connections to the web server, as if they came to it. */
export function tunnelsInto(
  server: Server,
  input: { origin: string; identity: RelayIdentity; keys: PhoneKeys },
) {
  const { identity, keys } = input;
  const own = new URL(input.origin);
  /** Each connection, and its phone's key once it said it. */
  const open = new Map<Duplex, string | undefined>();
  const adopt = (request: IncomingMessage) => {
    if (open.has(request.socket)) asOwnRequest(request, own);
  };
  server.prependListener("request", adopt);
  server.prependListener("upgrade", adopt);

  /** `raw` carries TLS that only the phone and this instance can read. */
  function add(raw: Duplex): void {
    if (open.size >= maxOpen) {
      raw.on("error", () => {}).destroy();
      return;
    }
    const socket = new TLSSocket(raw, {
      isServer: true,
      minVersion: "TLSv1.3",
      ...identity.tls,
    });
    let watch: NodeJS.Timeout | undefined;
    open.set(socket, undefined);
    const cut = () => {
      clearInterval(watch);
      open.delete(socket);
      socket.destroy();
      raw.destroy();
    };
    // A phone leaving, or one that is not ours: both ends are just closed.
    for (const end of [socket, raw]) end.on("error", cut).once("close", cut);
    const welcome = (key: string) => {
      open.set(socket, key);
      Object.defineProperty(socket, "remoteAddress", { value: addressOf(key) });
      // A phone unlinked while connected does not stay.
      watch = setInterval(() => {
        if (!keys.isLive(key)) cut();
      }, recheckMs);
      watch.unref();
      server.emit("connection", socket);
    };
    greet(socket, keys, { welcome, cut });
  }

  return {
    add,
    keyOf: (socket: Duplex) => open.get(socket),
    closeAll(): void {
      for (const socket of open.keys()) socket.destroy();
    },
  };
}

export type Tunnels = ReturnType<typeof tunnelsInto>;
