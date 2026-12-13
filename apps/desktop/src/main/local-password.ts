import { existsSync } from "node:fs";
import type { WebContents } from "electron";
import { z } from "zod";
import { bridgeChannels } from "../bridge-api.ts";
import { handleBridge, type Signed } from "./bridge-handler.ts";
import type { Cipher } from "./instances.ts";
import {
  needsPassword,
  rememberPassword,
  setPassword,
} from "./local-account.ts";
import type { LocalServer } from "./local-server.ts";

const passwordSchema = z.string().min(10).max(128);

/**
 * The password of this Mac's own instance (D-210): the page chooses it, the app
 * keeps it sealed. A remote instance's password is none of the app's business.
 */
export function installLocalPassword(
  page: WebContents,
  signed: () => Signed | undefined,
  local: LocalServer,
  cipher: Cipher,
): void {
  // Never asks for the origin of an instance that was never started: that
  // would choose its port and write into a folder that does not exist.
  const isLocal = async () =>
    existsSync(local.files.settings) &&
    signed()?.origin === (await local.origin());
  const handle = (
    channel: string,
    run: (...args: unknown[]) => Promise<unknown>,
  ) => handleBridge(page, signed, channel, run);
  handle(bridgeChannels.needsPassword, async () =>
    (await isLocal()) ? needsPassword(local.files, cipher) : false,
  );
  handle(bridgeChannels.setPassword, async (next) => {
    if (!(await isLocal())) return null;
    const origin = await local.origin();
    await setPassword(origin, local.files, cipher, passwordSchema.parse(next));
    return null;
  });
  handle(bridgeChannels.rememberPassword, async (next) => {
    if (!(await isLocal())) return null;
    await rememberPassword(local.files, cipher, passwordSchema.parse(next));
    return null;
  });
}
