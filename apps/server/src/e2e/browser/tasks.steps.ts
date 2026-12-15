import { expect } from "vitest";
import { answered, button, picks, sees, shot } from "./actions.ts";
import { openPixel } from "./memory.steps.ts";
import type { World } from "./world.ts";

/** Tranche 12: a card given to the « Recherche » group, ticked, commented, moved. */
export async function managesACard(world: World): Promise<void> {
  const { page, fake } = world;
  await page.goto(world.server.origin);
  await page.getByRole("link", { name: "Tâches", exact: true }).click();
  await page.getByRole("link", { name: "To-do", exact: true }).click();
  await sees(page, "À faire");
  await button(page, "+ Ajouter une carte").first().click();
  const title = page.getByLabel("Titre de la carte");
  await title.fill("Préparer le TDAC");
  await title.press("Enter");
  await title.press("Escape");
  await button(page, "Ouvrir la carte « Préparer le TDAC »").click();
  const panel = page.getByRole("dialog", { name: "Détail de la carte" });
  // The group's chief shares it out: woken a while later, beside the other
  // steps, it must not take one of their answers.
  fake.queue({ chunks: ["Je m’en charge."], for: "a assigné la carte" });
  await panel.getByRole("button", { name: "+ Assigner" }).click();
  await page.getByRole("menuitemcheckbox", { name: /Recherche/ }).click();
  await page.keyboard.press("Escape");
  await panel.getByRole("button", { name: "Retirer Recherche" }).waitFor();
  await panel.getByRole("button", { name: "Modifier" }).click();
  await panel
    .getByRole("textbox", { name: "Description Markdown" })
    .fill("- [ ] Réserver le vol\n- [ ] Trouver l'hôtel");
  await panel.getByRole("button", { name: "Enregistrer" }).click();
  await panel.locator(".streamdown input[type=checkbox]").first().click();
  await panel.getByText("1/2").waitFor();
  await panel.getByLabel("Commentaire").fill("Le vol part **vendredi**.");
  await panel.getByRole("button", { name: "Envoyer" }).click();
  // The comment itself, not the draft still in its field while it is sent.
  await panel.getByText("vendredi", { exact: true }).waitFor();
  await picks(panel, "Colonne", /^En cours/);
  await panel
    .getByText(/a déplacé la carte de « À faire » à « En cours »/)
    .waitFor();
  // Sent, the draft empties even though the card moved meanwhile.
  await panel.locator("textarea:placeholder-shown").waitFor();
  await shot(page, "55-task-card");
  await panel.getByRole("button", { name: "Fermer le détail" }).click();
  await shot(page, "56-task-board");
}

/** The spaces of the sidebar: one hidden from « ⋯ », then pinned back. */
export async function hidesASpace(world: World): Promise<void> {
  const { page } = world;
  const talks = page.getByRole("link", { name: "Équipe", exact: true });
  const pins = button(page, "Afficher ou masquer des espaces").first();
  await pins.click();
  await page.getByRole("menuitemcheckbox", { name: /Équipe/ }).click();
  await talks.waitFor({ state: "detached" });
  await page.getByRole("menuitemcheckbox", { name: /Équipe/ }).click();
  await page.keyboard.press("Escape");
  await talks.waitFor();
}

/** A second board for another project, then back to « Général » (D-133). */
export async function addsABoard(world: World): Promise<void> {
  const { page } = world;
  await page.getByRole("link", { name: "Tâches", exact: true }).click();
  await page.getByRole("link", { name: "To-do", exact: true }).click();
  await page.getByRole("button", { name: /Tableau affiché : Général/ }).click();
  await page.getByRole("menuitem", { name: "+ Nouveau tableau" }).click();
  const dialog = page.getByRole("dialog", { name: "Nouveau tableau" });
  await dialog.getByLabel("Nom du tableau").fill("Voyage");
  await button(dialog, "Créer le tableau").click();
  await page
    .getByRole("button", { name: /Tableau affiché : Voyage/ })
    .waitFor();
  await sees(page, "0 carte");
  await shot(page, "57-task-boards");
  await page.getByRole("button", { name: /Tableau affiché : Voyage/ }).click();
  await page.getByRole("menuitemradio", { name: "Général" }).click();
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
