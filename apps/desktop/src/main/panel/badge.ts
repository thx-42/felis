import { panelSchema } from "@felis/shared";
import type { Signed } from "../bridge-handler.ts";
import { logger } from "../log.ts";

const everyMs = 5_000;

/** How many things wait for the person, next to the menu-bar icon (D-252). */
export function watchBadge(
  signed: () => Signed | undefined,
  show: (waiting: number, working: number) => void,
) {
  let generation = 0;
  const read = async () => {
    const current = signed();
    if (current === undefined) return [0, 0] as const;
    const since = encodeURIComponent(new Date().toISOString());
    const response = await fetch(`${current.origin}/api/panel?since=${since}`, {
      headers: { authorization: `Bearer ${current.token}` },
      signal: AbortSignal.timeout(10_000),
    });
    // An instance from before the panel has nothing to count.
    if (!response.ok) return [0, 0] as const;
    const panel = panelSchema.parse(await response.json());
    return [panel.needs.length, panel.working.length] as const;
  };
  let pending = false;
  const tick = () => {
    if (pending) return;
    pending = true;
    const request = generation;
    void read()
      .then(([waiting, working]) => {
        if (request === generation) show(waiting, working);
      })
      .catch((error: unknown) => {
        logger.debug({ err: error }, "the badge could not be read");
        if (request === generation) show(0, 0);
      })
      .finally(() => {
        if (request === generation) pending = false;
      });
  };
  const timer = setInterval(tick, everyMs);
  tick();
  return {
    reset() {
      generation++;
      pending = false;
      show(0, 0);
      tick();
    },
    stop() {
      generation++;
      clearInterval(timer);
    },
  };
}
