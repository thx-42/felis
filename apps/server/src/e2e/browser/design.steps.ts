import type { Locator, Page } from "playwright";
import { answered, button, sees, shot, write } from "./actions.ts";
import { artifactWindow } from "./artifacts.steps.ts";
import { openPixel } from "./memory.steps.ts";
import type { World } from "./world.ts";

const canvas = {
  boards: [
    {
      file: "home.html",
      title: "Accueil · bureau",
      x: 0,
      y: 0,
      w: 1280,
      h: 800,
    },
    {
      file: "phone.html",
      title: "Accueil · téléphone",
      x: 1360,
      y: 0,
      w: 390,
      h: 844,
    },
  ],
};
const cta = (label: string, top: number) =>
  `<button class="cta" data-style="Bouton principal" style="position: absolute; left: 100px; top: ${top}px; width: 240px; height: 60px; border-radius: 12px">${label}</button>`;
const board = (title: string, buttons: string) =>
  `<!doctype html><html><head><title>${title}</title></head><body style="margin: 0"><h1 style="position: absolute; left: 100px; top: 40px; margin: 0; font-size: 48px">${title}</h1>${buttons}</body></html>`;
const files = [
  { path: "canvas.json", content: JSON.stringify(canvas) },
  {
    path: "home.html",
    content: board(
      "Cabinet Lemoine",
      cta("Prendre rendez-vous", 200) + cta("Nos tarifs", 300),
    ),
  },
  { path: "phone.html", content: board("Lemoine", cta("Appeler", 200)) },
];

/** Clicks a board's sheet where a point of the page is, whatever the zoom. */
async function at(sheet: Locator, x: number, y: number, double = false) {
  const box = await sheet.boundingBox();
  if (!box) throw new Error("the board is not on screen");
  const scale = box.width / 1280;
  const position = { x: x * scale, y: y * scale };
  if (double) await sheet.dblclick({ position });
  else await sheet.click({ position });
}

async function version(panel: Locator, number: number) {
  await panel
    .getByRole("button", { name: `Version affichée : Version ${number} ·` })
    .waitFor();
}

async function makesTheDesign(page: Page, world: World) {
  world.fake.queue(
    {
      chunks: ["Je m'y mets."],
      tool: {
        name: "begin_artifact",
        input: {
          title: "Site du cabinet",
          kind: "design",
          plan: "Deux plans.",
        },
      },
    },
    {
      chunks: [],
      tool: {
        name: "create_artifact",
        input: { title: "Site du cabinet", kind: "design", files },
      },
    },
    { chunks: ["Voici deux plans."] },
  );
  await write(page, "Dessine le site du cabinet.");
  await answered(page, "Voici deux plans.");
}

/**
 * Tranche 10, 6 (D-126): a design in its window, changed by hand, commented
 * on one style and on a whole board; each comment wakes Pixel.
 */
export async function editsADesign(world: World): Promise<void> {
  const { page, fake } = world;
  await openPixel(page, world);
  await makesTheDesign(page, world);
  const panel = artifactWindow(page, "Site du cabinet");
  const desk = button(panel, "Accueil · bureau");
  await desk.waitFor();
  // A click picks the button; the others of its style are marked too.
  await at(desk, 220, 230);
  await sees(
    page,
    "Style « Bouton principal » · 3 éléments, marqués en pointillé",
  );
  const radius = panel.getByRole("textbox", { name: "Arrondi" });
  await radius.fill("2px");
  await radius.press("Enter");
  await version(panel, 2);
  await shot(page, "t10-design-picked");
  fake.queue({ chunks: ["J'arrondis moins les trois boutons."] });
  const side = panel.getByRole("complementary", {
    name: "Propriétés de l'élément",
  });
  await side.getByLabel("Commenter pour l'agent").fill("Trop arrondi.");
  await button(side, "Envoyer").click();
  await answered(page, "J'arrondis moins les trois boutons.");
  await sees(page, /style « Bouton principal » \(3 éléments/);
  // A double click rewrites a title in place.
  await at(desk, 200, 60, true);
  await page.keyboard.press("ControlOrMeta+A");
  await page.keyboard.type("Cabinet Lemoine & associés");
  await page.keyboard.press("Enter");
  await version(panel, 3);
  await panel
    .frameLocator('iframe[title="Accueil · bureau"]')
    .getByText("Cabinet Lemoine & associés")
    .waitFor();
  await button(panel, "Désélectionner").click();
  // A comment on a whole board.
  await panel.getByRole("button", { name: "Commenter le plan" }).last().click();
  await sees(page, "Sur tout le plan « Accueil · téléphone »");
  fake.queue({ chunks: ["J'aère l'écran du téléphone."] });
  await panel
    .getByRole("textbox", { name: "Commenter", exact: true })
    .fill("Trop chargé.");
  // The bubble's, not the conversation's: it comes last.
  await button(panel, "Envoyer").last().click();
  await answered(page, "J'aère l'écran du téléphone.");
  await shot(page, "t10-design-comments");
}
