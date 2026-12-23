import type { Locator, Page } from "playwright";
import { expect } from "vitest";
import {
  button,
  closeSettings,
  gone,
  openWorkspace,
  saveChanges,
  shot,
} from "./actions.ts";
import type { World } from "./world.ts";

const link = (page: Page, name: string) =>
  page.getByRole("link", { name, exact: true });

async function choose(page: Page, menu: string, item: string): Promise<void> {
  await button(page, menu).click();
  await page.getByRole("menuitem", { name: item, exact: true }).click();
}

async function name(page: Page, field: string, value: string, submit: string) {
  await page.getByLabel(field, { exact: true }).fill(value);
  await button(page, submit).click();
}

/** Who is in the room, from the top of its conversation. */
export async function openRoomSheet(page: Page): Promise<Locator> {
  await page
    .getByTitle(/^Voir la fiche de #/)
    .first()
    .click();
  const sheet = page.getByRole("dialog", { name: /^#/ });
  await sheet.waitFor();
  return sheet;
}

async function opensRightClickMenus(page: Page): Promise<void> {
  // A right click under the list creates; on an agent, it reaches them.
  const list = page.getByRole("navigation", { name: "Salons et fils" });
  const box = await list.boundingBox();
  await list.click({
    button: "right",
    position: { x: 40, y: (box?.height ?? 100) - 20 },
  });
  await page.getByRole("menuitem", { name: "Nouveau salon" }).waitFor();
  await shot(page, "20-bis-empty-menu");
  await page.keyboard.press("Escape");
  const sheet = await openRoomSheet(page);
  await sheet.getByRole("button", { name: /^Minou Chef/ }).click({
    button: "right",
  });
  await page.getByRole("menuitem", { name: "Message privé" }).waitFor();
  await shot(page, "20-ter-agent-menu");
  await page.keyboard.press("Escape");
  await button(sheet, "Fermer").click();
}

/** D-244: a room's settings, each tab, saved at once. */
async function changesTheRoom(page: Page): Promise<void> {
  const tab = (name: RegExp) =>
    page
      .getByRole("navigation", { name: "Réglages du salon" })
      .getByRole("link", { name });
  await choose(page, "Actions du salon japon", "Réglages du salon");
  await page.getByLabel("Description").fill("Préparer le voyage d’avril.");
  await shot(page, "19b-room-general");
  await tab(/^Agent principal/).click();
  await page.getByRole("radio", { name: /^Minou/ }).waitFor();
  await shot(page, "19c-room-principal");
  await tab(/^Accès/).click();
  await page.getByRole("heading", { name: /voi(t|ent) ce salon$/ }).waitFor();
  await shot(page, "19d-room-access");
  await tab(/^Permissions/).click();
  await page.getByRole("switch", { name: "Fichiers : Tout le monde" }).click();
  await shot(page, "19e-room-permissions");
  await saveChanges(page);
  await closeSettings(page);
}

/** Rooms and categories: create, rename, move, drag, delete. */
export async function managesRooms(world: World): Promise<void> {
  const { page } = world;
  await page.goto(world.server.origin);
  await openWorkspace(page);
  await link(page, "général").waitFor();
  const voyages = page.getByRole("region", { name: "Voyages", exact: true });
  const inside = (room: string) =>
    voyages.getByRole("link", { name: room, exact: true });

  // The « + » of the rooms makes a room, or the category to put it in.
  await button(page, "Nouveau salon").click();
  await shot(page, "22-create-menu");
  await button(page, "Nouvelle catégorie de salon").click();
  await name(page, "Nom de la catégorie", "Voyages", "Créer la catégorie");
  await choose(page, "Actions de la catégorie Voyages", "Nouveau salon ici");
  await page.getByLabel("Salon privé : choisir qui y a accès").check();
  await shot(page, "19-private-room");
  await name(page, "Nom du salon", "japon", "Créer le salon");
  await inside("japon").waitFor();
  await page.waitForURL(/\/t\//);

  await changesTheRoom(page);
  const sheet = await openRoomSheet(page);
  await sheet.getByText("Préparer le voyage d’avril.").waitFor();
  await button(sheet, "Fermer").click();

  await opensRightClickMenus(page);

  await choose(page, "Actions du salon japon", "Renommer");
  await name(page, "Nouveau nom", "kyoto", "Renommer");
  await inside("kyoto").waitFor();

  await link(page, "kyoto").click({ button: "right" });
  await shot(page, "20-room-menu");
  await page.getByRole("menuitem", { name: "Déplacer vers" }).hover();
  await page.getByRole("menuitem", { name: "Sans catégorie" }).click();
  await gone(inside("kyoto"));
  await link(page, "kyoto").waitFor();

  await link(page, "kyoto").dragTo(button(page, "Voyages"));
  await inside("kyoto").waitFor();
  await shot(page, "21-category");
  await choose(page, "Actions de la catégorie Voyages", "Supprimer");
  await button(page, "Supprimer").click();
  await gone(voyages);
  await link(page, "kyoto").waitFor();

  await choose(page, "Actions du salon kyoto", "Supprimer");
  await shot(page, "23-delete-room");
  await button(page, "Supprimer").click();
  await gone(link(page, "kyoto"));
  expect(await link(page, "général").count()).toBe(1);
}
