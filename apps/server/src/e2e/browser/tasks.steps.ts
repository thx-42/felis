import { expect } from "vitest";
import {
  answered,
  button,
  closeSettings,
  openWorkspaceSettings,
  shot,
} from "./actions.ts";
import { openPixel } from "./memory.steps.ts";
import type { World } from "./world.ts";

/** Tranche 12: a card given to the « Recherche » group, ticked, commented, moved. */
export async function managesACard(world: World): Promise<void> {
  const { page, fake } = world;
  await page.goto(world.server.origin);
  await page.getByRole("link", { name: "Tâches", exact: true }).click();
  await page.getByRole("tab", { name: "À faire", exact: true }).click();
  const title = page.getByLabel("Ajouter une chose à faire");
  await title.fill("Préparer le TDAC");
  await title.press("Enter");
  await button(page, "Ouvrir la carte « Préparer le TDAC »").click();
  const panel = page.getByRole("dialog", { name: "Détail de la carte" });
  // The group's chief shares it out: woken a while later, beside the other
  // steps, it must not take one of their answers.
  fake.queue({ chunks: ["Je m’en charge."], for: "a assigné la carte" });
  await button(panel, "Recherche").click();
  await panel
    .getByRole("button", { name: "Recherche", pressed: true })
    .waitFor();
  await panel.getByRole("button", { name: "Modifier" }).click();
  await panel
    .getByRole("textbox", { name: "Description Markdown" })
    .fill("- [ ] Réserver le vol\n- [ ] Trouver l'hôtel");
  await panel.getByRole("button", { name: "Enregistrer" }).click();
  await panel.getByText("Réserver le vol").click();
  await expect
    .poll(() => panel.getByLabel("Réserver le vol").isChecked())
    .toBe(true);
  await panel.getByLabel("Commentaire").fill("Le vol part **vendredi**.");
  await panel.getByRole("button", { name: "Envoyer" }).click();
  // The comment itself, not the draft still in its field while it is sent.
  await panel.getByText("vendredi", { exact: true }).waitFor();
  await button(panel, "En cours").click();
  await panel
    .getByText(/a déplacé la carte de « À faire » à « En cours »/)
    .waitFor();
  // Sent, the draft empties even though the card moved meanwhile.
  await panel.locator("textarea:placeholder-shown").waitFor();
  await shot(page, "55-task-card");
  await panel.getByRole("button", { name: "Fermer", exact: true }).click();
  await shot(page, "56-task-board");
}

/** The tools of the sidebar: one pinned from the settings, then taken off. */
export async function hidesASpace(world: World): Promise<void> {
  const { page } = world;
  await openWorkspaceSettings(world, "Apparence");
  const team = page.getByRole("link", { name: "Équipe", exact: true });
  const shown = page.getByRole("switch", { name: "Équipe" });
  await shown.click();
  await closeSettings(page);
  await team.waitFor();
  await openWorkspaceSettings(world, "Apparence");
  await shown.click();
  await closeSettings(page);
  await team.waitFor({ state: "detached" });
}

/** A second board for another project, then back to « Général » (D-133). */
export async function addsABoard(world: World): Promise<void> {
  const { page } = world;
  await page.getByRole("link", { name: "Tâches", exact: true }).click();
  await page.getByRole("tab", { name: "À faire", exact: true }).click();
  const boards = page.getByRole("button", { name: /^Tableaux : / });
  await boards.click();
  await page.getByRole("menuitem", { name: "Nouveau tableau" }).click();
  const dialog = page.getByRole("dialog", { name: "Nouveau tableau" });
  await dialog.getByLabel("Nom du tableau").fill("Voyage");
  await button(dialog, "Créer le tableau").click();
  await button(page, "Tableaux : Voyage").waitFor();
  await button(page, "Ouvrir la carte « Préparer le TDAC »").waitFor({
    state: "detached",
  });
  await shot(page, "57-task-boards");
  await boards.click();
  await page.getByRole("menuitem", { name: "Général" }).click();
  await button(page, "Ouvrir la carte « Préparer le TDAC »").waitFor();
}

/** « #Prép » names the card to Pixel: it reads it, the chip opens it. */
export async function mentionsACard(world: World): Promise<void> {
  const { page, fake } = world;
  await openPixel(page, world);
  const composer = page.getByRole("textbox", { name: /^Écrire à / });
  await composer.fill("Regarde #Prép");
  await page.getByRole("option", { name: /#Préparer le TDAC/ }).waitFor();
  await composer.press("Enter");
  expect(await composer.inputValue()).toBe("Regarde #Préparer le TDAC ");
  // Woken by the card meanwhile, Pixel's own turn on it is not this one.
  fake.queue({ chunks: ["Je m’en occupe."], for: "Regarde" });
  await composer.press("Enter");
  await answered(page, "Je m’en occupe.");
  const sent =
    fake.calls.findLast((call) => call.body?.includes("Regarde"))?.body ?? "";
  expect(sent).toContain("Réserver le vol");
  expect(sent).toContain("update_card");
  await page
    .getByRole("link", { name: /Préparer le TDAC/ })
    .first()
    .click();
  await page.getByRole("dialog", { name: "Détail de la carte" }).waitFor();
  await shot(page, "58-card-mention");
}
