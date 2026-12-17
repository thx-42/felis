import { expect, test } from "vitest";
import { tourSteps } from "./steps.ts";

test("with a workspace, the tour visits the workspace and ends at the composer", () => {
  const steps = tourSteps(true);
  expect(steps.map((step) => step.id)).toEqual([
    "intro",
    "dm",
    "workspace",
    "rooms",
    "tools",
    "team",
    "workspace-settings",
    "composer",
  ]);
  expect(steps).toHaveLength(8);
  expect(steps[0]).toEqual({ id: "intro", anchor: null, view: "dm" });
  expect(steps.at(-1)).toEqual({
    id: "composer",
    anchor: "composer",
    view: "dm",
  });
  expect(
    steps.filter((step) => step.view === "workspace").map((step) => step.id),
  ).toEqual(["rooms", "tools", "team", "workspace-settings"]);
});

test("without a workspace, the tour shows add-workspace and account", () => {
  const steps = tourSteps(false);
  expect(steps.map((step) => step.id)).toEqual([
    "intro",
    "dm",
    "add-workspace",
    "account",
    "composer",
  ]);
  expect(steps).toHaveLength(5);
});
