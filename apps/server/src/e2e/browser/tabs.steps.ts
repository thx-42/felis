import type { Page } from "playwright";
import { expect } from "vitest";
import { shot } from "./actions.ts";
import type { World } from "./world.ts";

/** Tabs change the address without loading a page: poll it. */
const at = (page: Page, test: (url: URL) => boolean) =>
  // A miss shows the address the page is at, not just « false ».
  expect
    .poll(() => {
      const url = new URL(page.url());
      return test(url) ? true : url.href;
    })
    .toBe(true);

const tabs = (page: Page) =>
  page.getByRole("tablist", { name: "Onglets ouverts" }).getByRole("tab");

async function search(page: Page, text: string): Promise<void> {
  const start = performance.now();
  await page.keyboard.press("ControlOrMeta+k");
  const input = page.getByPlaceholder(
    "Rechercher partout : sessions, projets, tâches, agenda…",
  );
  await input.waitFor();
  if (process.env.FELIS_SHOTS)
    process.stdout.write(
      `Search visible: ${Math.round(performance.now() - start)} ms\n`,
    );
  await input.fill(text);
}

/** Tabs across the top and ⌘K, as in vision.html "Onglets et recherche". */
export async function opensTabsAndSearches(world: World): Promise<void> {
  const { page } = world;
  await page.goto(world.server.origin);
  await page.waitForURL(/\/t\//);
  const room = page.url();
  // One page open needs no tabs: they come with the second.
  expect(await tabs(page).count()).toBe(0);

  // ⌘↵: the MCP settings in a second tab.
  await search(page, "reglages applications");
  const mcp = page.getByRole("option", {
    name: "Maison › Réglages › Applications",
  });
  await mcp.waitFor();
  await shot(page, "30-search-settings");
  await page.keyboard.press("ControlOrMeta+Enter");
  await at(page, (url) => url.search === "?section=mcp");
  await expect.poll(() => tabs(page).count()).toBe(2);

  // Back to the first tab: the room it showed.
  await tabs(page).first().click();
  await at(page, (url) => url.href === room);

  // An agent shows where it lives, as a breadcrumb.
  await search(page, "minou");
  await page.getByRole("option", { name: /Messages privés › Minou/ }).waitFor();
  await page.getByRole("option", { name: /# général › Minou/ }).waitFor();
  await shot(page, "31-search-agent");
  await page.keyboard.press("Escape");

  // « + » opens a tab on the day, which a double-click renames.
  await page.getByRole("button", { name: "Nouvel onglet" }).click();
  await at(page, (url) => url.pathname.endsWith("/today"));
  await expect.poll(() => tabs(page).count()).toBe(3);
  await tabs(page).last().dblclick();
  await page.getByRole("textbox", { name: "Nom de l’onglet" }).fill("Veille");
  await page.keyboard.press("Enter");
  await tabs(page).filter({ hasText: "Veille" }).waitFor();
  await page.getByRole("button", { name: "Fermer l’onglet" }).last().click();
  await expect.poll(() => tabs(page).count()).toBe(2);
  await tabs(page).first().click();

  // The tabs survive a reload; closing one keeps the other.
  await page.reload();
  await expect.poll(() => tabs(page).count()).toBe(2);
  await shot(page, "32-tabs");
  await page.getByRole("button", { name: "Fermer l’onglet" }).first().click();
  await expect.poll(() => tabs(page).count()).toBe(0);
  await at(page, (url) => url.search === "?section=mcp");
  await page.getByRole("heading", { name: "Applications", level: 1 }).waitFor();
}
