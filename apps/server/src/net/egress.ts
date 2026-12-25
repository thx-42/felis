import { lookup } from "node:dns/promises";
import { request as httpRequest, type IncomingHttpHeaders } from "node:http";
import { request as httpsRequest } from "node:https";
import { BlockList, isIP } from "node:net";
import { Readable } from "node:stream";

export type ResolvedAddress = { address: string; family: number };

/** Resolves a hostname to every address a connection might use. */
export type AddressLookup = (
  hostname: string,
) => Promise<readonly ResolvedAddress[]>;

export type EgressOptions = {
  /** Accepted URL protocols; http and https by default. */
  protocols?: readonly string[];
  /** Resolves hostnames; the system DNS by default. */
  lookup?: AddressLookup;
  /** Test seam for local mock servers; never set in production. */
  allowPrivate?: boolean;
};

export type EgressReason = "invalid" | "scheme" | "private" | "unresolved";

/** A URL refused before any connection is made. */
export class EgressError extends Error {
  readonly reason: EgressReason;

  constructor(reason: EgressReason, host: string, options?: ErrorOptions) {
    super(`URL refused (${reason}): ${host}`, options);
    this.name = "EgressError";
    this.reason = reason;
  }
}

const blockedV4List = new BlockList();
const blockedV6List = new BlockList();
const mappedV6List = new BlockList();

const blockedV4: ReadonlyArray<readonly [string, number]> = [
  ["0.0.0.0", 8],
  ["10.0.0.0", 8],
  ["100.64.0.0", 10],
  ["127.0.0.0", 8],
  ["169.254.0.0", 16],
  ["172.16.0.0", 12],
  ["192.0.0.0", 24],
  ["192.0.2.0", 24],
  ["192.168.0.0", 16],
  ["198.18.0.0", 15],
  ["198.51.100.0", 24],
  ["203.0.113.0", 24],
  ["224.0.0.0", 4],
  ["240.0.0.0", 4],
];

const blockedV6: ReadonlyArray<readonly [string, number]> = [
  ["::", 128],
  ["::1", 128],
  ["::", 96],
  ["64:ff9b::", 96],
  ["64:ff9b:1::", 48],
  ["100::", 64],
  ["2001::", 32],
  ["2001:10::", 28],
  ["2001:20::", 28],
  ["2001:db8::", 32],
  ["2002::", 16],
  ["3fff::", 20],
  ["fc00::", 7],
  ["fe80::", 10],
  ["fec0::", 10],
  ["ff00::", 8],
];

for (const [network, prefix] of blockedV4) {
  blockedV4List.addSubnet(network, prefix, "ipv4");
}
for (const [network, prefix] of blockedV6) {
  blockedV6List.addSubnet(network, prefix, "ipv6");
}
// A separate list: in BlockList, IPv4-mapped ranges also match IPv4 checks.
mappedV6List.addSubnet("::ffff:0:0", 96, "ipv6");

/** Without the brackets of a URL or the zone of a local address. */
export function bareAddress(address: string): string {
  const unbracketed =
    address.startsWith("[") && address.endsWith("]")
      ? address.slice(1, -1)
      : address;
  const zone = unbracketed.indexOf("%");
  return zone === -1 ? unbracketed : unbracketed.slice(0, zone);
}

/** True only for a globally reachable unicast IP address. */
export function isPublicAddress(address: string): boolean {
  const bare = bareAddress(address);
  const family = isIP(bare);
  if (family === 4) return !blockedV4List.check(bare, "ipv4");
  if (family === 6) {
    if (mappedV6List.check(bare, "ipv6")) return false;
    return !blockedV6List.check(bare, "ipv6");
  }
  return false;
}

const systemLookup: AddressLookup = async (hostname) => {
  const addresses = await lookup(hostname, { all: true });
  return addresses.map(({ address, family }) => ({ address, family }));
};

/**
 * Checks a URL's scheme, literal address or DNS answers before fetching it,
 * returning the validated addresses so callers can pin the connection.
 */
export async function resolveEgress(
  rawUrl: string,
  options: EgressOptions = {},
): Promise<{ url: URL; addresses: readonly ResolvedAddress[] }> {
  let url: URL;
  try {
    url = new URL(rawUrl);
  } catch (cause) {
    throw new EgressError("invalid", rawUrl, { cause });
  }
  const protocols = options.protocols ?? ["http:", "https:"];
  if (!protocols.includes(url.protocol)) {
    throw new EgressError("scheme", url.hostname);
  }
  const host = bareAddress(url.hostname);
  if (host === "") throw new EgressError("invalid", url.hostname);
  const family = isIP(host);
  if (options.allowPrivate === true) {
    return {
      url,
      addresses: family === 0 ? [] : [{ address: host, family }],
    };
  }
  if (family !== 0) {
    if (!isPublicAddress(host)) throw new EgressError("private", host);
    return { url, addresses: [{ address: host, family }] };
  }
  let addresses: readonly ResolvedAddress[];
  try {
    addresses = await (options.lookup ?? systemLookup)(host);
  } catch (cause) {
    throw new EgressError("unresolved", host, { cause });
  }
  if (addresses.length === 0) throw new EgressError("unresolved", host);
  for (const { address } of addresses) {
    if (!isPublicAddress(address)) throw new EgressError("private", host);
  }
  return { url, addresses };
}

/**
 * Checks a URL's scheme, literal address or DNS answers before fetching it.
 * A hostname is refused when any resolved address is private or local.
 */
export async function assertEgressAllowed(
  rawUrl: string,
  options: EgressOptions = {},
): Promise<URL> {
  return (await resolveEgress(rawUrl, options)).url;
}

type RequestHeaders = ConstructorParameters<typeof Headers>[0];

function toNodeHeaders(
  headers: RequestHeaders | undefined,
): Record<string, string> {
  const out: Record<string, string> = {};
  if (headers === undefined) return out;
  for (const [name, value] of new Headers(headers).entries()) {
    out[name] = value;
  }
  return out;
}

function toWebHeaders(headers: IncomingHttpHeaders): Headers {
  const out = new Headers();
  for (const [name, value] of Object.entries(headers)) {
    if (value === undefined) continue;
    if (Array.isArray(value)) {
      for (const item of value) out.append(name, item);
    } else {
      out.set(name, value);
    }
  }
  return out;
}

function pinnedLookup(addresses: readonly ResolvedAddress[]) {
  const first = addresses[0];
  return (
    _hostname: string,
    options: { all?: boolean },
    callback: (
      error: NodeJS.ErrnoException | null,
      address: string | readonly ResolvedAddress[],
      family?: number,
    ) => void,
  ) => {
    if (first === undefined) {
      callback(new Error("No validated address"), "");
      return;
    }
    if (options.all) {
      callback(null, [...addresses]);
      return;
    }
    callback(null, first.address, first.family);
  };
}

const nullBodyStatuses = new Set([101, 204, 205, 304]);

/**
 * Performs an HTTP(S) request pinned to already-validated IP addresses so DNS
 * rebinding cannot redirect the connection to a private host.
 */
export function pinnedFetch(
  url: URL,
  init: {
    method?: string;
    headers?: RequestHeaders;
    body?: string | ArrayBuffer | ArrayBufferView | null | undefined;
    signal?: AbortSignal;
  },
  addresses: readonly ResolvedAddress[],
): Promise<Response> {
  const send = url.protocol === "https:" ? httpsRequest : httpRequest;
  return new Promise<Response>((resolve, reject) => {
    const req = send(
      url,
      {
        method: init.method ?? "GET",
        headers: toNodeHeaders(init.headers),
        ...(init.signal === undefined ? {} : { signal: init.signal }),
        ...(addresses.length === 0
          ? {}
          : { lookup: pinnedLookup(addresses) as never }),
      },
      (incoming) => {
        const status = incoming.statusCode ?? 500;
        const headers = toWebHeaders(incoming.headers);
        if (nullBodyStatuses.has(status)) {
          incoming.resume();
          resolve(new Response(null, { status, headers }));
          return;
        }
        resolve(
          new Response(Readable.toWeb(incoming) as ReadableStream, {
            status,
            headers,
          }),
        );
      },
    );
    req.on("error", reject);
    if (typeof init.body === "string") {
      req.end(init.body);
    } else if (init.body instanceof ArrayBuffer) {
      req.end(Buffer.from(init.body));
    } else if (init.body !== undefined && init.body !== null) {
      req.end(
        Buffer.from(
          init.body.buffer,
          init.body.byteOffset,
          init.body.byteLength,
        ),
      );
    } else {
      req.end();
    }
  });
}
