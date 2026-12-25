import type Docker from "dockerode";
import { expect, test } from "vitest";
import { cutNetwork, ensureComputerNetwork } from "./computer-network.ts";
import { CUT_INTERFACES } from "./lan-guard.ts";
import { BRIDGE_NAME_OPTION } from "./project-network.ts";

/** Docker's networks, as far as this module asks. */
function networks(existing: string[]) {
  const created: string[] = [];
  const docker = {
    getNetwork: (name: string) => ({
      inspect: async () => {
        if (existing.includes(name)) return {};
        throw Object.assign(new Error("no such network"), { statusCode: 404 });
      },
    }),
    createNetwork: async ({ Name }: { Name: string }) => {
      created.push(Name);
      existing.push(Name);
    },
  } as unknown as Docker;
  return { docker, created };
}

test("a cut computer goes on a network the local rules cover, made once", async () => {
  const { docker, created } = networks([]);
  for (let turn = 0; turn < 2; turn += 1) {
    expect(await ensureComputerNetwork(docker, false, "bridge")).toBe(
      cutNetwork.Name,
    );
  }
  expect(created).toEqual([cutNetwork.Name]);
  const bridge = cutNetwork.Options?.[BRIDGE_NAME_OPTION] ?? "";
  expect(bridge.startsWith(CUT_INTERFACES.replace("+", ""))).toBe(true);
  // Linux allows 15 characters.
  expect(bridge.length).toBeLessThanOrEqual(15);
});

test("a computer let on the local network stays on the usual one", async () => {
  const { docker, created } = networks([]);
  expect(await ensureComputerNetwork(docker, true, "bridge")).toBe("bridge");
  expect(created).toEqual([]);
});
