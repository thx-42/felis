import {
  type AppUpdateReply,
  appUpdateAskSchema,
  instanceResetAskSchema,
} from "@felis/shared";
import type { UtilityProcess } from "electron";
import type { LocalServer } from "./local-server.ts";
import { logger } from "./log.ts";

/** What the local server asks the app: its next version, or to be erased. */
export async function answerServer(
  hooks: Pick<LocalServer, "onUpdateAsk" | "onReset">,
  child: Pick<UtilityProcess, "postMessage">,
  message: unknown,
): Promise<void> {
  if (instanceResetAskSchema.safeParse(message).success) {
    await hooks.onReset?.();
    return;
  }
  const asked = appUpdateAskSchema.safeParse(message);
  if (!asked.success || hooks.onUpdateAsk === undefined) return;
  const { id, ask } = asked.data;
  let reply: AppUpdateReply = { id, ok: false };
  try {
    reply = { id, ok: true, next: await hooks.onUpdateAsk(ask) };
  } catch (error) {
    logger.warn({ err: error }, "the update asked for failed");
  }
  child.postMessage(reply);
}
