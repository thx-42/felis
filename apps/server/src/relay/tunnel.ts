import { timingSafeEqual } from "node:crypto";
import type { IncomingMessage, Server } from "node:http";
import type { Duplex } from "node:stream";
import { TLSSocket } from "node:tls";
import type { RelayIdentity } from "./identity.ts";

const greetingMs = 10_000;
/** Only a reverse proxy may say these, and there is none here. */
const proxyHeaders = new Set(["x-forwarded-for", "cf-connecting-ip"]);

/**
 * The phone shows the pages on an address of its own, http://localhost:<port>.
 * Here they are this instance's: every origin check then means the same.
 */
function asOwnRequest(request: IncomingMessage, own: URL): void {
  const page = `http://${request.headers.host}`;
  const raw: string[] = [];
  for (let at = 0; at + 1 < request.rawHeaders.length; at += 2) {
    const name = request.rawHeaders[at] ?? "";
    const value = request.rawHeaders[at + 1] ?? "";
    const lower = name.toLowerCase();
    if (proxyHeaders.has(lower)) continue;
    if (lower === "host") raw.push(name, own.host);
    else if (lower === "origin" && value === page) raw.push(name, own.origin);
    else raw.push(name, value);
  }
  request.rawHeaders = raw;
  for (const name of proxyHeaders) delete request.headers[name];
  request.headers.host = own.host;
  if (request.headers.origin === page) request.headers.origin = own.origin;
}

/** Lets in a phone that says the access key, and cuts anything else. */
function greet(
  socket: TLSSocket,
  accessKey: Buffer,
  then: { welcome: () => void; cut: () => void },
) {
  let heard = Buffer.alloc(0);
  const timer = setTimeout(then.cut, greetingMs);
  socket.once("close", () => clearTimeout(timer));
  const listen = (chunk: Buffer) => {
    heard = Buffer.concat([heard, chunk]);
    if (heard.length < accessKey.length) return;
    clearTimeout(timer);
    socket.off("data", listen);
    socket.pause();
    if (!timingSafeEqual(heard.subarray(0, accessKey.length), accessKey)) {
      then.cut();
      return;
    }
    then.welcome();
    // The request's first bytes often come along with the key.
    socket.unshift(heard.subarray(accessKey.length));
    process.nextTick(() => socket.resume());
  };
  socket.on("data", listen);
}

/** Hands the phones' connections to the web server, as if they came to it. */
export function tunnelsInto(
  server: Server,
  { origin, identity }: { origin: string; identity: RelayIdentity },
) {
  const own = new URL(origin);
  const open = new Set<Duplex>();
  const adopt = (request: IncomingMessage) => {
    if (open.has(request.socket)) asOwnRequest(request, own);
  };
  server.prependListener("request", adopt);
  server.prependListener("upgrade", adopt);
  return {
    /** `raw` carries TLS that only the phone and this instance can read. */
    add(raw: Duplex): void {
      const socket = new TLSSocket(raw, {
        isServer: true,
        minVersion: "TLSv1.3",
        ...identity.tls,
      });
      open.add(socket);
      const cut = () => {
        open.delete(socket);
        socket.destroy();
        raw.destroy();
      };
      // A phone leaving, or one that is not ours: both ends are just closed.
      for (const end of [socket, raw]) end.on("error", cut).once("close", cut);
      greet(socket, identity.accessKey, {
        welcome: () => server.emit("connection", socket),
        cut,
      });
    },
    closeAll(): void {
      for (const socket of open) socket.destroy();
    },
  };
}

export type Tunnels = ReturnType<typeof tunnelsInto>;
