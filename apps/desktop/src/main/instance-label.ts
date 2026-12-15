import { execFile } from "node:child_process";
import { hostname } from "node:os";
import { promisify } from "node:util";
import { t } from "../i18n.ts";
import { logger } from "./log.ts";

/** The name macOS shows for this computer, such as "MacBook Air de Camille". */
async function macName(): Promise<string> {
  if (process.platform === "linux") return hostname();
  try {
    const { stdout } = await promisify(execFile)("scutil", [
      "--get",
      "ComputerName",
    ]);
    if (stdout.trim()) return stdout.trim();
  } catch (error) {
    logger.warn({ err: error }, "this computer's name could not be read");
  }
  return hostname().replace(/\.local$/, "");
}

/** What the title bar calls an instance: this Mac, or a server's address. */
export async function instanceLabel(
  origin: string,
  local: boolean,
): Promise<{ name: string; place: string }> {
  return local
    ? { name: await macName(), place: t("titlebar.local") }
    : { name: new URL(origin).host, place: t("titlebar.cloud") };
}
