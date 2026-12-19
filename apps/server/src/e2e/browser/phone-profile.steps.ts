import type { Locator, Page } from "playwright";

export async function phoneProfile(page: Page, link: Locator) {
  const actions = page.getByRole("button", { name: /Actions de Minou/ });
  await actions.tap();
  await page.getByRole("menuitem", { name: "Mettre en sourdine" }).tap();
  await link.getByRole("img", { name: "Sourdine" }).waitFor();
  await actions.tap();
  await page.getByRole("menuitem", { name: "Réactiver le son" }).tap();
  await link
    .getByRole("img", { name: "Sourdine" })
    .waitFor({ state: "detached" });
  await link.tap();
  const more = page.getByRole("button", { name: "Actions de la conversation" });
  await more.tap();
  await page.getByRole("menuitem", { name: "Voir le profil" }).tap();
  const profile = page.getByRole("dialog", { name: /Profil de Minou/ });
  await profile.getByRole("button", { name: "Fermer", exact: true }).tap();
  await more.tap();
  await page.getByRole("menuitem", { name: "Modifier l’agent" }).tap();
  await page.waitForURL(/\/agents\//);
  await page.goto(new URL("/messages", page.url()).href);
}
