import type { GatewayOverview, SidebarMember } from "@felis/shared";
import { expect, test } from "vitest";
import { buildCreateInput, initialForm } from "./wizard-model.ts";

const overview: GatewayOverview = {
  connections: [],
  notifyConnectionId: null,
  canManage: true,
  selfMemberId: "h1",
  macMachines: [],
};

const agents: SidebarMember[] = [
  { id: "a1", kind: "agent", handle: "ada", displayName: "Ada" },
];

test("imessage photon create sends the project id in config and the secret", () => {
  const form = initialForm({ network: "imessage" }, overview, agents);
  form.name = "Perso";
  form.imMode = "photon";
  form.photonProjectId = " proj-1 ";
  form.projectSecret = "secret-1";
  expect(buildCreateInput("imessage", form)).toEqual({
    network: "imessage",
    mode: "photon",
    name: "Perso",
    agentMemberId: "a1",
    config: { photonProjectId: "proj-1" },
    secrets: { projectSecret: "secret-1" },
  });
});
