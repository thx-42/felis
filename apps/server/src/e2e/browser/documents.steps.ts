import { expect } from "vitest";
import { button, gone, openSpaces, shot } from "./actions.ts";
import type { World } from "./world.ts";

/** Clicked by mistake: undone at once, then deleted, found in the trash and put back. */
export async function deletesAFile({ page, server }: World): Promise<void> {
  await page.goto(server.origin);
  const spaces = await openSpaces(page);
  await spaces.getByRole("button", { name: /^Atelier/ }).click();
  await page.getByRole("link", { name: "Fichiers", exact: true }).click();
  await page.getByText("Dépose tes fichiers ici").waitFor();
  const names = ["devis-cuisine.txt", "facture-edf.txt", "bail.txt"];
  await page
    .locator('input[type="file"]')
    .first()
    .setInputFiles(
      names.map((name) => ({
        name,
        mimeType: "text/plain",
        buffer: Buffer.from(`Contenu de ${name}`),
      })),
    );
  const menu = page.getByRole("button", { name: "Actions sur bail.txt" });
  await menu.waitFor();
  await shot(page, "files-list");
  const deletes = async () => {
    await menu.click();
    await page.getByRole("menuitem", { name: "Supprimer…" }).click();
    const ask = page.getByRole("dialog", { name: "Supprimer « bail.txt » ?" });
    await ask.getByText("Part", { exact: true }).first().waitFor();
    await shot(page, "files-ask");
    await button(ask, "Supprimer").click();
    await gone(menu);
  };
  await deletes();
  await button(page, "Annuler").waitFor();
  await shot(page, "files-undo");
  await button(page, "Annuler").click();
  await menu.waitFor();

  await deletes();
  await gone(page.getByRole("dialog"));
  await button(page, "Corbeille").click();
  await page.getByText(/^Supprimé par Teo/).waitFor();
  await shot(page, "files-trash");
  await page.setViewportSize({ width: 390, height: 844 });
  await shot(page, "phone-files-trash");
  await button(page, "Restaurer").click();
  await page.getByText(/^La corbeille est vide/).waitFor();
  await page.getByRole("button", { name: "Fichiers", exact: true }).click();
  await menu.waitFor();
  await shot(page, "phone-files");
  expect(
    await page.evaluate<number>("document.documentElement.scrollWidth"),
  ).toBeLessThanOrEqual(390);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.locator(".m-lst").getByText("bail.txt").click();
  await button(page, "Supprimer…").waitFor();
  await page.goBack();
  await page.getByRole("button", { name: "Grille", exact: true }).click();
  await page.locator(".m-gridf").waitFor();
  await shot(page, "files-cards");
  await page.goForward();
  await button(page, "Supprimer…").waitFor();
  await shot(page, "files-sheet");
}
