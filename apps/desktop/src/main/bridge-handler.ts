import type { DesktopErrorCode } from "@felis/shared";
import { type IpcMainInvokeEvent, ipcMain, type WebContents } from "electron";
import type { BridgeResult } from "../bridge-api.ts";
import { logger } from "./log.ts";

export type Signed = { origin: string; token: string };

/** An error the page may see: its code only, never its stack. */
export type CodedError = Error & { code: DesktopErrorCode };

function coded(error: unknown): error is CodedError {
  return (
    error instanceof Error && "code" in error && typeof error.code === "string"
  );
}

/** Other views of the app that show the signed-in instance: the panel (D-253). */
const alsoTrusted = new Set<WebContents>();

export function trustBridge(contents: WebContents): void {
  alsoTrusted.add(contents);
  contents.once("destroyed", () => alsoTrusted.delete(contents));
}

/** Only the instance's top page: never a frame inside it, never another site. */
function fromInstance(
  event: IpcMainInvokeEvent,
  page: WebContents,
  signed: Signed | undefined,
): boolean {
  const frame = event.senderFrame;
  return (
    signed !== undefined &&
    (event.sender === page || alsoTrusted.has(event.sender)) &&
    frame !== null &&
    frame === event.sender.mainFrame &&
    new URL(frame.url).origin === signed.origin
  );
}

/** A bridge call (D-196): answered for the signed-in instance's page only. */
export function handleBridge(
  page: WebContents,
  signed: () => Signed | undefined,
  channel: string,
  run: (...args: unknown[]) => Promise<unknown>,
): void {
  ipcMain.handle(
    channel,
    async (event, ...args: unknown[]): Promise<BridgeResult> => {
      if (!fromInstance(event, page, signed())) {
        return { ok: false, code: "denied" };
      }
      try {
        return { ok: true, value: await run(...args) };
      } catch (error) {
        if (coded(error) && error.code !== "failed") {
          return { ok: false, code: error.code };
        }
        logger.error({ err: error, channel }, "a bridge call failed");
        return { ok: false, code: "failed" };
      }
    },
  );
}
