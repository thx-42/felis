import { once } from "node:events";
import { createServer } from "node:net";
import type { Env } from "../env.ts";
import { AppError } from "../errors.ts";

/** Fails when the listen address is taken, most likely by another instance. */
export async function assertAddressFree({
  host,
  port,
}: Env["listen"]): Promise<void> {
  const probe = createServer();
  try {
    probe.listen(port, host);
    await once(probe, "listening");
  } catch (error) {
    if (!(error instanceof Error && "code" in error)) throw error;
    if (error.code !== "EADDRINUSE") throw error;
    throw new AppError("INSTANCE_RUNNING", "common:errors.instanceRunning", {
      cause: error,
      params: { address: `${host}:${port}` },
    });
  }
  probe.close();
  await once(probe, "close");
}
