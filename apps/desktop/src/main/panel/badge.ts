import { panelSchema } from "@felis/shared";
import type { Signed } from "../bridge-handler.ts";
import { logger } from "../log.ts";

const everyMs = 5_000;

/** How many things wait for the person, next to the menu-bar icon (D-252). */
export function watchBadge(
  signed: () => Signed | undefined,
  show: (waiting: number, working: number) => void,
): () => void {
  const read = async () => {
    const current = signed();
    if (current === undefined) return show(0, 0);
    const since = encodeURIComponent(new Date().toISOString());
    const response = await fetch(`${current.origin}/api/panel?since=${since}`, {
      headers: { authorization: `Bearer ${current.token}` },
      signal: AbortSignal.timeout(10_000),
    });
    // An instance from before the panel has nothing to count.
    if (!response.ok) return show(0, 0);
    const panel = panelSchema.parse(await response.json());
    show(panel.needs.length, panel.working.length);
  };
  const tick = () =>
    void read().catch((error: unknown) => {
      logger.debug({ err: error }, "the badge could not be read");
      show(0, 0);
    });
  const timer = setInterval(tick, everyMs);
  tick();
  return () => clearInterval(timer);
}
