import type { GatewayConnection, GatewayNetwork } from "@felis/shared";
import type { WizardRequest } from "./types.ts";

export function initialMode<T extends string>(
  request: WizardRequest,
  connection: GatewayConnection | undefined,
  network: GatewayNetwork,
  allowed: readonly T[],
  fallback: T,
): T {
  if (request.network !== network) return fallback;
  const value = request.mode ?? connection?.mode;
  return allowed.find((mode) => mode === value) ?? fallback;
}
