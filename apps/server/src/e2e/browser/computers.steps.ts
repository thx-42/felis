import type { Locator } from "playwright";
import { expect } from "vitest";
import { button, sees, shot } from "./actions.ts";
import type { World } from "./world.ts";

/**
 * Slice 24: a computer added, woken, changed and deleted from its page. The
 * test spawner has no container, so the screens themselves are not opened.
 */
export async function managesAComputer(world: World): Promise<void> {
  const { page } = world;
  await page.goto(`${world.server.origin}/settings?section=computers`);
  // Two workspaces may each have their own computers: the first one's.
  const add = button(page, "Ajouter").first();
  await add.click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("textbox", { name: "Nom" }).fill("Atelier");
  await button(dialog, "4 Go").click();
  await sees(page, "Environ 11 navigateurs à la fois");
  const network = dialog.getByRole("switch", { name: "Réseau local" });
  expect(await network.getAttribute("aria-checked")).toBe("false");
  await dialog
    .getByRole("group", { name: "Agents" })
    .getByRole("switch")
    .first()
    .click();
  await button(dialog, "Ajouter").click();
  await dialog.waitFor({ state: "detached" });

  const card = cardOf(page.locator(".m-pcc"), "Atelier");
  await button(card, "Réveiller").click();
  await card.getByText("Réveillé", { exact: true }).waitFor();
  await shot(page, "90-computers");
  await button(card, "Endormir").click();
  await card.getByText("Dort depuis").first().waitFor();

  await button(card, "Configurer").click();
  await dialog.getByRole("textbox", { name: "Nom" }).fill("Bureau");
  await button(dialog, "Enregistrer").click();
  await dialog.waitFor({ state: "detached" });
  const renamed = cardOf(page.locator(".m-pcc"), "Bureau");
  await button(renamed, "Configurer").click();
  await button(dialog, "Supprimer").click();
  await dialog.getByText("Supprimer Bureau ?").waitFor();
  await button(dialog, "Supprimer").click();
  await renamed.waitFor({ state: "detached" });
}

function cardOf(items: Locator, name: string): Locator {
  return items.filter({ hasText: name });
}
