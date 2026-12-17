import type { Locator, Page } from "playwright";
import { expect } from "vitest";
import { answered, button, gone, sees, shot, write } from "./actions.ts";
import { artifactWindow } from "./artifacts.steps.ts";
import { openPixel } from "./memory.steps.ts";
import type { World } from "./world.ts";

const title = "Affiche du festival";
const home = "home.html";
const tickets = "tickets.html";
const poster = "poster.html";
const fullscreenHint =
  "Double-clic sur le nom d'un plan pour l'ouvrir en plein écran";

const canvas = {
  pages: [
    { id: "screens", name: "Écrans" },
    { id: "variants", name: "Variantes" },
  ],
  boards: [
    {
      file: home,
      title: "Accueil",
      page: "screens",
      x: 0,
      y: 0,
      w: 1280,
      h: 800,
      expand: "fill",
    },
    {
      file: tickets,
      title: "Billetterie",
      page: "screens",
      x: 1360,
      y: 0,
      w: 390,
      h: 844,
    },
    {
      file: poster,
      title: "Affiche animée",
      page: "variants",
      x: 0,
      y: 0,
      w: 1080,
      h: 1350,
    },
  ],
};
const board = (heading: string, style = "") =>
  `<!doctype html><html><head><title>${heading}</title><style>body { margin: 0; padding: 48px; font-size: 32px } ${style}</style></head><body><h1>${heading}</h1></body></html>`;
const files = [
  { path: "canvas.json", content: JSON.stringify(canvas) },
  { path: home, content: board("Festival des toits") },
  { path: tickets, content: board("Billets") },
  {
    path: poster,
    content: board(
      "Toute la nuit",
      "@keyframes rise { from { transform: translateY(200px) } to { transform: none } } h1 { animation: rise 2s ease-out infinite }",
    ),
  },
];

async function makesTheDesign(page: Page, world: World) {
  world.fake.queue(
    {
      chunks: ["Je m'y mets."],
      tool: {
        name: "begin_artifact",
        input: { title, kind: "design", plan: "Trois plans, deux pages." },
      },
    },
    {
      chunks: [],
      tool: {
        name: "create_artifact",
        input: { title, kind: "design", files },
      },
    },
    { chunks: ["Voici l'affiche et les écrans."] },
  );
  await write(page, "Dessine l'affiche du festival.");
  await answered(page, "Voici l'affiche et les écrans.");
}

/** A board of the canvas; one of another page is there, but unseen. */
const node = (panel: Locator, file: string) =>
  panel.locator(`.react-flow__node[data-id="${file}"]`);
/** The name of a board, above it. */
const nameOf = (panel: Locator, file: string) =>
  node(panel, file).getByTitle(fullscreenHint);

const item = (page: Page, name: string) =>
  page.getByRole("menuitem", { name, exact: true });

async function pageMenu(panel: Locator, name: string) {
  await button(panel, "Pages").click();
  await item(panel.page(), name).click();
}

/** The header names the page shown: a change of pages is saved by then. */
async function onPage(panel: Locator, name: string) {
  await button(panel, "Pages").getByText(name, { exact: true }).waitFor();
}

async function switchesAndPauses(panel: Locator) {
  const page = panel.page();
  await nameOf(panel, home).waitFor();
  await nameOf(panel, tickets).waitFor();
  expect(await node(panel, poster).isVisible()).toBe(false);
  await button(panel, "Pages").click();
  await item(page, "Variantes").waitFor();
  await shot(page, "t27-pages-menu");
  await item(page, "Variantes").click();
  await nameOf(panel, poster).waitFor();
  await gone(node(panel, home));
  // The board has told it moves: its strip plays and pauses it.
  await button(node(panel, poster), "Pause").click();
  await button(node(panel, poster), "Lecture").waitFor();
}

/** Whether "Supprimer la page" is offered on the page shown. */
async function mayDelete(panel: Locator): Promise<boolean> {
  const page = panel.page();
  await button(panel, "Pages").click();
  const entry = item(page, "Supprimer la page");
  await entry.waitFor();
  const enabled = await entry.isEnabled();
  await page.keyboard.press("Escape");
  await gone(entry);
  return enabled;
}

async function changesThePages(panel: Locator) {
  const page = panel.page();
  await pageMenu(panel, "Nouvelle page");
  await onPage(panel, "Page 3");
  await sees(page, "Cette page est vide.");
  await pageMenu(panel, "Renommer la page");
  const dialog = page.getByRole("dialog", { name: "Renommer la page" });
  await dialog.getByLabel("Nom de la page").fill("Brouillons");
  await button(dialog, "Renommer la page").click();
  await onPage(panel, "Brouillons");

  await pageMenu(panel, "Variantes");
  await nameOf(panel, poster).click({ button: "right" });
  await item(page, "Déplacer vers…").click();
  await item(page, "Brouillons").click();
  await gone(node(panel, poster));
  await sees(page, "Cette page est vide.");

  await pageMenu(panel, "Brouillons");
  await nameOf(panel, poster).waitFor();
  expect(await mayDelete(panel)).toBe(false);
  await pageMenu(panel, "Variantes");
  await onPage(panel, "Variantes");
  expect(await mayDelete(panel)).toBe(true);
  await pageMenu(panel, "Supprimer la page");
  await onPage(panel, "Écrans");
  await button(panel, "Pages").click();
  await item(page, "Brouillons").waitFor();
  expect(await item(page, "Variantes").count()).toBe(0);
  await page.keyboard.press("Escape");
  await gone(item(page, "Brouillons"));
}

async function playsFullScreen(panel: Locator) {
  const page = panel.page();
  const full = page.getByRole("dialog", { name: "Plein écran", exact: true });
  await button(panel, "Plein écran").click();
  await full.getByRole("toolbar", { name: "Accueil" }).waitFor();
  await full.getByText("1 / 2").waitFor();
  await page.keyboard.press("ArrowRight");
  await full.getByRole("toolbar", { name: "Billetterie" }).waitFor();
  await full.getByText("2 / 2").waitFor();
  await page.keyboard.press("Escape");
  await full.waitFor({ state: "detached" });
  await panel.waitFor();

  await pageMenu(panel, "Brouillons");
  await nameOf(panel, poster).dblclick();
  await full
    .getByRole("slider", { name: "Position dans l'animation" })
    .waitFor();
  await shot(page, "t27-fullscreen");
  await button(full, "Pause").click();
  await button(full, "Lecture").waitFor();
  await page.keyboard.press("Escape");
  await full.waitFor({ state: "detached" });
  await panel.waitFor();
}

/**
 * Tranche 27, 1-3 (D-271 to D-273): a design of two pages, one changed by
 * hand, then its boards full screen and its animation on a timeline.
 */
export async function browsesPagesAndPlays(world: World): Promise<void> {
  const { page } = world;
  await openPixel(page, world);
  await makesTheDesign(page, world);
  const panel = artifactWindow(page, title);
  await switchesAndPauses(panel);
  await changesThePages(panel);
  await playsFullScreen(panel);
}
