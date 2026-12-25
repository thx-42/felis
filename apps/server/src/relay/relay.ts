import { randomBytes } from "node:crypto";
import { readFile, rename, writeFile } from "node:fs/promises";
import { Server } from "node:http";
import { join } from "node:path";
import type { Duplex } from "node:stream";
import {
  type RelayAddress,
  type RelaySettings,
  type RelayState,
  relaySettingsSchema,
} from "@felis/shared";
import type { ServerType } from "@hono/node-server";
import type { Logger } from "pino";
import type { Database } from "../db/database.ts";
import { loadRelayIdentity } from "./identity.ts";
import { openRelayLink, type RelayLink } from "./link.ts";
import { createPhoneKeys } from "./phone-keys.ts";
import { type Tunnels, tunnelsInto } from "./tunnel.ts";

const byDefault: RelaySettings = { enabled: true, url: null };

async function readSettings(
  path: string,
  logger: Pick<Logger, "warn">,
): Promise<RelaySettings> {
  let text: string;
  try {
    text = await readFile(path, "utf8");
  } catch (error) {
    if (error instanceof Error && "code" in error && error.code === "ENOENT") {
      return byDefault;
    }
    throw error;
  }
  try {
    return relaySettingsSchema.parse(JSON.parse(text));
  } catch (error) {
    // Off rather than on a relay somebody may have refused.
    logger.warn({ err: error, path }, "Relay settings unreadable: relay off");
    return { enabled: false, url: null };
  }
}

/** Phones reach this instance from anywhere, through a relay (D-417). */
export async function createRelay(input: {
  db: Database;
  dataDir: string;
  origin: string;
  relayUrl: string | null;
  logger: Pick<Logger, "info" | "warn">;
}) {
  const { dataDir, origin, relayUrl: defaultUrl, logger } = input;
  const path = join(dataDir, "relay.json");
  const identity = await loadRelayIdentity(dataDir);
  const keys = createPhoneKeys(input.db);
  // An https address already takes phones there, encrypted all the way.
  const direct = new URL(origin).protocol === "https:";
  let settings = await readSettings(path, logger);
  let tunnels: Tunnels | undefined;
  let link: RelayLink | undefined;

  const wanted = () => (settings.enabled ? (settings.url ?? defaultUrl) : null);

  function apply(): void {
    link?.stop();
    link = undefined;
    tunnels?.closeAll();
    const url = wanted();
    if (tunnels === undefined || direct || url === null) return;
    link = openRelayLink({ url, identity, tunnels, logger });
  }

  function status(): RelayState["status"] {
    if (wanted() === null) return "off";
    if (direct) return "direct";
    return link?.isConnected() ? "connected" : "connecting";
  }

  return {
    state: (): RelayState => ({ ...settings, defaultUrl, status: status() }),
    /** For one phone being linked, over the owner's own session only. */
    address(): RelayAddress | null {
      const url = wanted();
      if (url === null || !link?.isConnected()) return null;
      const key = keys.show().toString("base64url");
      return { url, id: identity.id, key };
    },
    /** The phone at the other end of `socket` signed in: its own key. */
    keyFor(socket: Duplex, sessionToken: string): string | undefined {
      const shown = tunnels?.keyOf(socket);
      if (shown === undefined) return undefined;
      return keys.exchange(shown, sessionToken)?.toString("base64url");
    },
    async configure(next: RelaySettings): Promise<void> {
      const draft = `${path}.${randomBytes(6).toString("hex")}.tmp`;
      await writeFile(draft, JSON.stringify(next), { mode: 0o600 });
      await rename(draft, path);
      const before = wanted();
      settings = next;
      if (wanted() !== before) apply();
    },
    start(server: ServerType): void {
      // felis serves HTTP/1.1; the type also allows HTTP/2.
      if (!(server instanceof Server)) return;
      tunnels = tunnelsInto(server, { origin, identity, keys });
      apply();
    },
    stop(): void {
      link?.stop();
      tunnels?.closeAll();
    },
  };
}

export type Relay = Awaited<ReturnType<typeof createRelay>>;
