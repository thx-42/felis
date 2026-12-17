import { agentAppearanceSchema, cardSchema } from "@felis/shared";
import { expect, test } from "vitest";
import { plainCard } from "../runs/card-build.ts";
import { cardFromCall } from "../runs/tools.ts";

const agent = {
  memberId: "m1",
  appearance: agentAppearanceSchema.parse({ hue: 240, pattern: "solid" }),
};
const call = (custom: { cpus: number; memoryMb: number; diskGb: number }) =>
  cardFromCall(
    {
      toolName: "propose_project",
      input: { name: "pizzeria-site", size: "custom", custom },
    },
    agent,
  );

test("a propose_project call becomes a project card, in bytes", () => {
  expect(call({ cpus: 0.5, memoryMb: 256, diskGb: 2 })).toEqual({
    kind: "project",
    name: "pizzeria-site",
    size: "custom",
    custom: {
      cpus: 0.5,
      memoryBytes: 256 * 1024 ** 2,
      diskBytes: 2 * 1024 ** 3,
    },
    idleMinutes: 60,
  });
});

test("a share that is not a quarter of a CPU becomes no card", () => {
  expect(call({ cpus: 0.3, memoryMb: 256, diskGb: 2 })).toBeUndefined();
});

test("a show_place call becomes a place card", () => {
  const card = plainCard(
    "show_place",
    { place: "workspace.computers" },
    agent.appearance,
  );
  expect(card).toEqual({ kind: "place", place: "workspace.computers" });
  expect(
    cardSchema.parse({ kind: "place", place: "workspace.computers" }),
  ).toEqual({ kind: "place", place: "workspace.computers" });
});

test("an unknown place becomes no card", () => {
  expect(
    plainCard("show_place", { place: "https://x" }, agent.appearance),
  ).toBeUndefined();
});

test("a propose_workspace call becomes a workspace card", () => {
  expect(
    plainCard("propose_workspace", { name: "Maison" }, agent.appearance),
  ).toEqual({ kind: "workspace", name: "Maison" });
});

test("an empty workspace name becomes no card", () => {
  expect(
    plainCard("propose_workspace", { name: "" }, agent.appearance),
  ).toBeUndefined();
});
