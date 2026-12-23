import {
  type LookupAddress,
  type LookupAllOptions,
  type LookupOptions,
  lookup,
} from "node:dns";
import { isIP } from "node:net";
import { Agent, buildConnector } from "undici";
import { AppError } from "../errors.ts";
import { bareAddress, isPublicAddress } from "../net/egress.ts";

type LookupCallback = (
  error: NodeJS.ErrnoException | null,
  address: string | LookupAddress[],
  family?: number,
) => void;

function privateAddress(host: string): AppError {
  return new AppError("WEB_FETCH_PRIVATE", "runs:web.privateAddress", {
    params: { host },
  });
}

/** Resolves every address of a name and refuses it if one is not public. */
function guardedLookup(
  hostname: string,
  options: LookupOptions,
  callback: LookupCallback,
): void {
  const literal = bareAddress(hostname);
  const family = isIP(literal);
  if (family !== 0) {
    if (!isPublicAddress(literal)) {
      callback(privateAddress(literal), "");
      return;
    }
    if (options.all === true) callback(null, [{ address: literal, family }]);
    else callback(null, literal, family);
    return;
  }
  const lookupOptions: LookupAllOptions = { ...options, all: true };
  lookup(hostname, lookupOptions, (error, addresses) => {
    if (error !== null) {
      callback(error, "");
      return;
    }
    const blocked = addresses.find(({ address }) => !isPublicAddress(address));
    if (blocked !== undefined) {
      callback(privateAddress(hostname), "");
      return;
    }
    const first = addresses[0];
    if (first === undefined) {
      callback(new Error(`No address found for ${hostname}`), "");
      return;
    }
    if (options.all === true) callback(null, addresses);
    else callback(null, first.address, first.family);
  });
}

type Connector = ReturnType<typeof buildConnector>;
type ConnectorOptions = Parameters<Connector>[0];
type ConnectorCallback = Parameters<Connector>[1];

const baseConnector = buildConnector({ lookup: guardedLookup });

/**
 * Node skips the lookup function for literal IPs, so the connector checks
 * them before delegating to the connector that guards every DNS lookup.
 */
function connectsPublicAddress(
  options: ConnectorOptions,
  callback: ConnectorCallback,
): void {
  const host = bareAddress(options.hostname);
  if (isIP(host) !== 0 && !isPublicAddress(host)) {
    callback(privateAddress(host), null);
    return;
  }
  baseConnector(options, callback);
}

export const publicDispatcher: Agent = new Agent({
  connect: connectsPublicAddress,
});
