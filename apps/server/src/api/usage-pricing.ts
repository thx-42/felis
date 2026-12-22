import type { Logger } from "pino";
import { createPricing, type Pricing } from "../providers/pricing.ts";
import type { ApiDeps } from "./api.ts";

export function usagePricing(
  deps: Pick<ApiDeps, "pricing" | "dataDir"> & { logger?: Logger | undefined },
): Pricing {
  return (
    deps.pricing ??
    createPricing({
      dataDir: deps.dataDir,
      ...(deps.logger && { logger: deps.logger }),
    })
  );
}
