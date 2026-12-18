import type { Page } from "playwright";
import { expect } from "vitest";
import {
  button,
  closeSettings,
  openWorkspaceSettings,
  picks,
  sees,
  shot,
} from "./actions.ts";
import type { World } from "./world.ts";

const member = (page: Page, name: string) =>
  page.getByRole("switch", { name, exact: true });

/** D-244: a role is made, becomes a team, and its lock holds. */
export async function makesATeamOfARole(world: World): Promise<void> {
  const { page } = world;
  await openWorkspaceSettings(world, "Rôles");
  await button(page, "Nouveau").click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Nom").fill("Atelier");
  await shot(page, "95-new-role");
  await button(dialog, "Créer le rôle").click();
  await page.getByRole("heading", { name: "Atelier", level: 2 }).waitFor();
  await member(page, "Minou Chef").click();
  await expect
    .poll(() => member(page, "Minou Chef").getAttribute("aria-checked"))
    .toBe("true");
  await page.getByRole("switch", { name: "Ce rôle est une équipe" }).click();
  await sees(page, "Ce que Minou Chef peut faire");
  await picks(page, "Modifier ses agents", /^Seul/);
  await button(page, "Modifier ses agents : Seul").waitFor();
  await shot(page, "96-team");
  await button(page, "Verrouiller l’équipe").click();
  await sees(page, "Équipe verrouillée");
  await expect.poll(() => member(page, "Minou Chef").isDisabled()).toBe(true);
  await shot(page, "97-locked-team");
  await page.setViewportSize({ width: 390, height: 844 });
  await shot(page, "97b-phone-role");
  await button(page, "Retour").last().click();
  await button(page, "Nouveau").waitFor();
  await shot(page, "97c-phone-roles");
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.getByRole("button", { name: /^Atelier/ }).click();
  await button(page, "Déverrouiller l’équipe").first().click();
  await expect.poll(() => member(page, "Minou Chef").isEnabled()).toBe(true);
  await closeSettings(page);
}

/** D-244: roles given from the members' page, then by a right click. */
export async function givesRoles(world: World): Promise<void> {
  const { page } = world;
  await openWorkspaceSettings(world, "Membres");
  await page.getByRole("searchbox").fill("minou");
  await button(page, "Rôles de Minou Chef").click();
  const atelier = page.getByRole("menuitemcheckbox", { name: /^Atelier/ });
  await atelier.click();
  await expect.poll(() => atelier.getAttribute("aria-checked")).toBe("false");
  await page.keyboard.press("Escape");
  await page.getByRole("searchbox").fill("");
  await shot(page, "98-members");
  await page.getByRole("link", { name: "Général", exact: true }).click();
  await page.getByLabel("Nom", { exact: true }).fill("Maison bis");
  await shot(page, "98b-workspace-general");
  await page.getByLabel("Nom", { exact: true }).fill("Maison");
  await closeSettings(page);

  await page.getByRole("link", { name: "général", exact: true }).click();
  await button(page, "Agents").click();
  await page
    .getByRole("button", { name: /Minou.*AGENT/ })
    .first()
    .click({ button: "right" });
  await page.getByRole("menuitem", { name: "Rôles" }).hover();
  await atelier.waitFor();
  await shot(page, "99-role-menu");
  // A hand slides from « Rôles » to the second menu; a jump would close it.
  const box = await atelier.boundingBox();
  await page.mouse.move((box?.x ?? 0) + 60, (box?.y ?? 0) + 12, { steps: 12 });
  await atelier.click();
  await expect.poll(() => atelier.getAttribute("aria-checked")).toBe("true");
  await shot(page, "99b-role-given");
  await page.keyboard.press("Escape");
  await page.keyboard.press("Escape");

  // The next steps find the workspace as it was.
  await openWorkspaceSettings(world, "Rôles");
  await page.getByRole("button", { name: /^Atelier/ }).click();
  await button(page, "Supprimer").click();
  await button(page.getByRole("dialog"), "Supprimer").click();
  await page
    .getByRole("button", { name: /^Atelier/ })
    .waitFor({ state: "detached" });
  await closeSettings(page);
}
