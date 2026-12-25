import type { Page } from "playwright";
import { expect } from "vitest";
import {
  answered,
  button,
  openPrivateTalk,
  openWorkspace,
  sees,
  shot,
} from "./actions.ts";
import type { World } from "./world.ts";

function composer(page: Page) {
  return page.getByRole("textbox", { name: /^Écrire à / });
}

/** Slice 3, additions: the `/` menu, and `/stats` answered by felis alone. */
export async function offersCommands(world: World): Promise<void> {
  const { page } = world;
  await openPrivateTalk(page, "Minou Chef");
  const calls = world.fake.calls.length;
  await composer(page).fill("/");
  const menu = page.getByRole("listbox", { name: "Suggestions" });
  await menu.getByText("/usage").waitFor();
  await shot(page, "t3-05-command-menu");
  await composer(page).fill("/stats");
  await composer(page).press("Escape");
  await composer(page).press("Enter");
  const panel = page.getByRole("region", { name: "Chiffres du fil" });
  await panel.getByText("vu par toi seul").waitFor();
  await panel.getByText("Messages").waitFor();
  await shot(page, "t3-06-stats");
  await panel.getByRole("button", { name: "Fermer" }).click();
  expect(world.fake.calls.length).toBe(calls);
}

/** A skill written in the Library, forced by $, with an attached file. */
export async function sendsAFileAndASkill(world: World): Promise<void> {
  const { page, fake } = world;
  const thread = page.url();
  await openWorkspace(page);
  await page.getByRole("link", { name: "Fichiers", exact: true }).click();
  await page.getByRole("tab", { name: "Savoir-faire" }).click();
  await button(page, "Nouveau savoir-faire").click();
  await page.locator("#skill-name").fill("courses");
  await page.locator("#skill-description").fill("Ranger une liste de courses");
  await page
    .getByRole("textbox", { name: "La méthode" })
    .fill("Toujours trier par rayon.");
  await button(page, "Enregistrer").click();
  await sees(page, "Ranger une liste de courses");
  await page.goto(thread);

  await page.getByRole("button", { name: /^Joindre/ }).click();
  const plus = page.getByRole("dialog", { name: "Ajouter" });
  await plus
    .locator('input[type="file"]')
    .last()
    .setInputFiles({
      name: "liste.csv",
      mimeType: "text/csv",
      buffer: Buffer.from("pain;2\nlait;1"),
    });
  await page
    .getByRole("list", { name: "Fichiers joints" })
    .getByText("liste.csv")
    .waitFor();
  await composer(page).fill("Range ma liste $cou");
  await page.getByRole("option", { name: /\$courses/ }).waitFor();
  await composer(page).press("Enter");
  expect(await composer(page).inputValue()).toBe("Range ma liste $courses ");
  await shot(page, "t3-07-skill-file");
  fake.queue({ chunks: ["Rayon boulangerie : pain."] });
  await composer(page).press("Enter");
  await answered(page, "Rayon boulangerie : pain.");
  const sent = fake.calls.at(-1)?.body ?? "";
  expect(sent).toContain("pain;2");
  expect(sent).toContain("Toujours trier par rayon.");
}
