import { lookup } from "node:dns/promises";
import { BlockList, isIP } from "node:net";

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
  ["100::", 64],
  ["2001:db8::", 32],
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

function bareAddress(address: string): string {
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
 * Checks a URL's scheme, literal address or DNS answers before fetching it.
 * A hostname is refused when any resolved address is private or local.
 */
export async function assertEgressAllowed(
  rawUrl: string,
  options: EgressOptions = {},
): Promise<URL> {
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
  if (options.allowPrivate === true) return url;
  if (isIP(host) !== 0) {
    if (!isPublicAddress(host)) throw new EgressError("private", host);
    return url;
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
  return url;
}
