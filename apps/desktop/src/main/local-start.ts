import { existsSync } from "node:fs";
import { app } from "electron";
import type { Cipher } from "./instances.ts";
import { localSession, PersonNeededError } from "./local-account.ts";
import type { LocalServer } from "./local-server.ts";
import { logger } from "./log.ts";
import { setOpenAtLogin } from "./login.ts";

/** Starts this Mac's felis and signs in to it, unless only the person can. */
export async function startLocal(
  local: LocalServer,
  cipher: Cipher,
  onBytes: (done: number, total: number) => void,
): Promise<{ origin: string; token: string | undefined }> {
  // The first time, felis opens at login: its agents keep working (D-202).
  const first = !existsSync(local.files.settings);
  const origin = await local.start(onBytes);
  const startable = process.platform === "darwin" || process.env.APPIMAGE;
  if (first && app.isPackaged && startable) {
    await setOpenAtLogin(true).catch((err: unknown) =>
      logger.warn({ err }, "could not enable startup at login"),
    );
  }
  try {
    return { origin, token: await localSession(origin, local.files, cipher) };
  } catch (error) {
    if (error instanceof PersonNeededError) return { origin, token: undefined };
    throw error;
  }
}
