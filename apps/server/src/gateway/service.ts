import { createRuntime, type RuntimeDeps } from "./runtime.ts";
import { dispatchApi } from "./service-dispatch.ts";
import { storeApi } from "./service-store.ts";
import type { GatewayService } from "./types.ts";

export type GatewayServiceDeps = RuntimeDeps;

export function createGatewayService(deps: GatewayServiceDeps): GatewayService {
  const runtime = createRuntime(deps);
  return {
    ...runtime.api,
    ...storeApi(deps, runtime),
    ...dispatchApi(runtime),
  };
}
