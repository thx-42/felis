import type { Page } from "playwright";
import { expect } from "vitest";
import {
  button,
  closeSettings,
  openWorkspaceSettings,
  sees,
  shot,
} from "./actions.ts";
import { openRoomSheet } from "./rooms.steps.ts";
import type { World } from "./world.ts";

/** A role among the stairs, from the most to the least power. */
const step = (page: Page, name: string) =>
  page
    .getByRole("group", { name: "Du plus au moins de pouvoir" })
    .getByRole("button", { name: new RegExp(`^${name}`) });

const member = (page: Page, name: string) =>
  page.getByRole("switch", { name, exact: true });

/** D-244: a role is made, becomes a team, and its lock holds. */
export async function makesATeamOfARole(world: World): Promise<void> {
  const { page } = world;
  await openWorkspaceSettings(world, "Rôles");
  await button(page, "Partir d’un modèle").click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Nom").fill("Atelier");
  await shot(page, "95-new-role");
  await button(dialog, "Créer le rôle").click();
  await step(page, "Atelier").waitFor();
  await member(page, "Minou Chef").click();
  await expect
    .poll(() => member(page, "Minou Chef").getAttribute("aria-checked"))
    .toBe("true");
  await page.getByRole("switch", { name: "Ce rôle est une équipe" }).click();
  // The chief's powers are the words of a sentence: press one to change it.
  await page.getByRole("button", { name: /^Modifier ses agents : / }).click();
  await button(page, "librement").click();
  await button(page, "Modifier ses agents : librement").waitFor();
  await shot(page, "96-team");
  await button(page, "Verrouiller l’équipe").click();
  await sees(page, "Équipe verrouillée");
  await expect.poll(() => member(page, "Minou Chef").isDisabled()).toBe(true);
  await shot(page, "97-locked-team");
  await page.setViewportSize({ width: 390, height: 844 });
  await shot(page, "97b-phone-role");
  await page.setViewportSize({ width: 1440, height: 900 });
  await button(page, "Déverrouiller l’équipe").first().click();
  await expect.poll(() => member(page, "Minou Chef").isEnabled()).toBe(true);
  await closeSettings(page);
}

/** D-244: roles given from the members' page, then by a right click. */
export async function givesRoles(world: World): Promise<void> {
  const { page } = world;
  await openWorkspaceSettings(world, "Membres");
  const search = page.getByRole("searchbox", { name: /nom ou un rôle/ });
  const atelier = page.getByRole("menuitemcheckbox", { name: /^Atelier/ });
  // A group never goes without a chief: another agent has to join first.
  await search.fill("minou");
  await button(page, "Rôles de Minou Chef").click();
  await atelier.click();
  await page.getByText(/^Atelier n’aurait plus de chef/).waitFor();
  await page.keyboard.press("Escape");
  await search.fill("nuage");
  await button(page, "Rôles de Nuage").click();
  await atelier.click();
  await expect.poll(() => atelier.getAttribute("aria-checked")).toBe("true");
  await page.keyboard.press("Escape");
  await search.fill("minou");
  await button(page, "Rôles de Minou Chef").click();
  await atelier.click();
  await expect.poll(() => atelier.getAttribute("aria-checked")).toBe("false");
  await page.keyboard.press("Escape");
  await search.fill("");
  await shot(page, "98-members");
  await page.getByRole("link", { name: "Général", exact: true }).click();
  await page.getByLabel("Nom", { exact: true }).fill("Maison bis");
  await shot(page, "98b-workspace-general");
  await page.getByLabel("Nom", { exact: true }).fill("Maison");
  await closeSettings(page);

  await page.getByRole("link", { name: "général", exact: true }).click();
  const sheet = await openRoomSheet(page);
  await sheet
    .getByRole("button", { name: /^Minou Chef/ })
    .click({ button: "right" });
  await page.getByRole("menuitem", { name: "Rôles" }).hover();
  await atelier.waitFor();
  await shot(page, "99-role-menu");
  // A hand slides from « Rôles » to the second menu; a jump would close it.
  const box = await atelier.boundingBox();
  await page.mouse.move((box?.x ?? 0) + 60, (box?.y ?? 0) + 12, { steps: 12 });
  await atelier.click();
  // Given, it moves the agent among its team: the menu goes with its old line.
  await atelier.waitFor({ state: "detached" });
  await shot(page, "99b-role-given");
  await sheet
    .getByRole("button", { name: /^Minou Chef/ })
    .click({ button: "right" });
  await page.getByRole("menuitem", { name: "Rôles" }).hover();
  await expect.poll(() => atelier.getAttribute("aria-checked")).toBe("true");
  await page.keyboard.press("Escape");
  await page.keyboard.press("Escape");
  await page.keyboard.press("Escape");

  // The next steps find the workspace as it was.
  await openWorkspaceSettings(world, "Rôles");
  await step(page, "Atelier").click();
  await button(page, "Supprimer").click();
  await button(page.getByRole("dialog"), "Supprimer").click();
  await step(page, "Atelier").waitFor({ state: "detached" });
  await closeSettings(page);
}
