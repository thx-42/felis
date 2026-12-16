import { type GatewayNetwork, gatewayNetworks } from "@felis/shared";
import { expect } from "vitest";
import type { GatewayAdapterFactory, GatewayService } from "../../types.ts";
import { registerDefaultAdapters } from "../index.ts";
import { createTestContext } from "../testing.ts";

export async function registerAdaptersCase(): Promise<void> {
  const made = await createTestContext({ network: "imessage" });
  const factories = new Map<string, GatewayAdapterFactory>();
  const gateway = {
    registerAdapter(network: GatewayNetwork, factory: GatewayAdapterFactory) {
      factories.set(network, factory);
    },
  } as unknown as GatewayService;
  registerDefaultAdapters(gateway, made.db);
  expect([...factories.keys()].sort()).toEqual([...gatewayNetworks].sort());
  const factory = factories.get("imessage");
  if (!factory) throw new Error("imessage adapter was not registered");
  const adapter = await factory(made.context);
  expect(adapter.supportsButtons).toBe(false);
}
