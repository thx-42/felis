import { afterAll, beforeAll, describe, expect, test } from "vitest";
import { button, gone, sees, shot } from "./actions.ts";
import { deletesAFile } from "./documents.steps.ts";
import * as install from "./install.steps.ts";
import { isRepresented } from "./representative.steps.ts";
import { switchesWithoutFlicker } from "./switching.steps.ts";
import { createWorld, type World } from "./world.ts";

/** The first run without a workspace: the agent lives in one's own space. */
describe("first run, workspace skipped", () => {
  let world: World;

  beforeAll(async () => {
    world = await createWorld();
  });
  afterAll(async () => {
    await world?.close();
  });

  test("account, a cat adopted for oneself alone", async () => {
    const { page } = world;
    await install.createAccount(world);
    // The Mac app opens "/" with its account already made: that is step 1.
    await page.goto(new URL("/", page.url()).href);
    await page.waitForURL(/\/welcome\/me$/);
    expect(await page.locator("#install-handle").inputValue()).toBe("teo");
    await shot(page, "mac-profile");
    await button(page, "Continuer").click();
    await page.waitForURL(/\/welcome$/);
    await shot(page, "mac-cover");
    await install.adoptsACat(world, "Minou", "Juste moi");
    // It stays in the talk with the new agent, with one's account at hand.
    await page.waitForURL(/\/w\/[^/]+\/t\//);
    const tour = page.getByRole("dialog", { name: "Visite" });
    await tour.getByText(/Je te fais faire le tour/).waitFor();
    await shot(page, "skip-tour");
    await button(tour, "Plus tard").click();
    await gone(tour);
    await page.getByTitle("Réglages", { exact: true }).waitFor();
    await shot(page, "skip-messages");
    await page.goto(new URL("/", page.url()).href);
    await page.waitForURL(/\/messages/);
    await sees(page, "Minou");
  });
  test("from a workspace to another, without a flicker", () =>
    switchesWithoutFlicker(world));
  test("slice 36. represented in another workspace, reply read then sent", () =>
    isRepresented(world));
  test("a file deleted by mistake comes back from the trash", () =>
    deletesAFile(world));
});
