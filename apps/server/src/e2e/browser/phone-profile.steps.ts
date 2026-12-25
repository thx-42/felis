import type { Page } from "playwright";
import { button } from "./actions.ts";

/** By touch: an agent's face, its sheet, its silence, then its settings. */
export async function phoneProfile(page: Page) {
  await page
    .getByRole("link", { name: /Minou Chef/ })
    .first()
    .tap();
  await page.getByTitle(/^Voir la fiche de Minou/).tap();
  const sheet = page.getByRole("dialog", { name: /^Minou/ });
  await button(sheet, "Silence").tap();
  await button(sheet, "Réactiver").tap();
  await button(sheet, "Silence").waitFor();
  await button(sheet, "Instructions").tap();
  await page.waitForURL(/\/agents\//);
}
