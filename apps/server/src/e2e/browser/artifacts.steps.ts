import type { Locator, Page } from "playwright";
import { expect } from "vitest";
import {
  answered,
  button,
  conversation,
  openWorkspace,
  picks,
  pressInFrame,
  sees,
  shot,
  write,
} from "./actions.ts";
import { openPixel } from "./memory.steps.ts";
import { type World, watch } from "./world.ts";

const title = "Quittances de loyer";

/** A small app that counts its receipts with `felis.storage`. */
const app = `<!doctype html><html><head><meta name="viewport" content="width=device-width">
<title>${title}</title></head><body><h1>${title}</h1>
<p id="count">…</p><button id="add">Ajouter</button>
<script src="app.js"></script></body></html>`;
const script = `const shown = document.getElementById("count");
const show = (n) => { shown.textContent = "Quittances : " + n; };
felis.storage.get("count").then((n) => show(n ?? 0));
document.getElementById("add").onclick = async () => {
  const n = ((await felis.storage.get("count")) ?? 0) + 1;
  await felis.storage.set("count", n);
  show(n);
};`;

/** An artifact open in its window over the app (D-126). */
export const artifactWindow = (page: Page, name: string) =>
  page.getByRole("dialog", { name: `Création « ${name} »` });

/** The strip of versions, at the foot, marks the one shown. */
export const showsVersion = (scope: Page | Locator, number: number) =>
  scope
    .getByRole("group", { name: "Versions" })
    .locator(`[aria-current="true"][aria-label^="Version ${number},"]`)
    .waitFor();

const frameOf = (page: Page) => page.frameLocator(`iframe[title="${title}"]`);

/** A visitor without an account: the app alone, its data in their browser. */
async function visitsAlone(world: World, link: string): Promise<void> {
  const stranger = await world.browser.newContext({ locale: "fr-FR" });
  const visitor = await watch(stranger, world.problems);
  await visitor.goto(`${world.server.origin}${link}`);
  await frameOf(visitor).getByText("Quittances : 0").waitFor();
  await pressInFrame(frameOf(visitor).getByRole("button", { name: "Ajouter" }));
  await frameOf(visitor).getByText("Quittances : 1").waitFor();
  await visitor.reload();
  await frameOf(visitor).getByText("Quittances : 1").waitFor();
  await shot(visitor, "t10-public-link");
  await stranger.close();
}

/** Tranche 10, 1-4: Pixel makes an app, Teo uses it, shares it by link. */
export async function makesAndSharesAnApp(world: World): Promise<void> {
  const { page, fake } = world;
  await openPixel(page, world);
  fake.queue(
    {
      chunks: ["Je m'y mets."],
      tool: {
        name: "begin_artifact",
        input: { title: title, kind: "app" },
      },
    },
    {
      chunks: [],
      tool: {
        name: "create_artifact",
        input: {
          title,
          files: [
            { path: "index.html", content: app },
            { path: "app.js", content: script },
          ],
        },
      },
    },
    { chunks: ["Voilà l'application."] },
  );
  await write(page, "Fais-moi une application de quittances.");
  await answered(page, "Voilà l'application.");
  await sees(page, "Application · v1");
  const panel = artifactWindow(page, title);
  await panel.waitFor();
  // A member's data is kept on the server, through the bridge.
  await frameOf(page).getByText("Quittances : 0").waitFor();
  await pressInFrame(frameOf(page).getByRole("button", { name: "Ajouter" }));
  await frameOf(page).getByText("Quittances : 1").waitFor();
  // Beside it, its own conversation, empty: the request stays where it was.
  await panel.getByRole("textbox").waitFor();
  await shot(page, "t10-app-panel");
  expect(await panel.getByText("Voilà l'application.").count()).toBe(0);
  await button(panel, "Partager").click();
  const shared = page.waitForResponse(
    (response) => response.request().method() === "PATCH" && response.ok(),
  );
  const sharing = page.getByRole("dialog", { name: "Qui peut l'ouvrir ?" });
  await button(sharing, "Tout le monde, avec le lien").click();
  await shared;
  await button(sharing, "Fermer").click();
  await button(panel, "Plus").click();
  const [alone] = await Promise.all([
    page.waitForEvent("popup"),
    page.getByRole("menuitem", { name: "Ouvrir seul dans un onglet" }).click(),
  ]);
  const link = new URL(alone.url()).pathname;
  await alone.close();
  expect(link).toMatch(/^\/a\/[A-Za-z0-9]+$/);

  await visitsAlone(world, link);

  // The window is over the app: closed, the workspace is there again.
  await page.keyboard.press("Escape");
  await panel.waitFor({ state: "detached" });
  await openWorkspace(page);
  await page.getByRole("link", { name: "Créations", exact: true }).click();
  await sees(page, title);
  await sees(page, "Public");
  await shot(page, "t10-artifacts-page");
}

/** The error the broken page below throws on purpose. */
export const brokenProbe = "drawGlobe is not defined";

/** Tranche 10: a page that fails while running goes back to Pixel to fix. */
export async function handsBackABrokenPage(world: World): Promise<void> {
  const { page, fake } = world;
  await openPixel(page, world);
  const broken = `<!doctype html><title>Visas</title><body><h1>Visas</h1>
<script>drawGlobe();</script></body>`;
  fake.queue(
    {
      chunks: ["Je fais la carte des visas."],
      tool: {
        name: "begin_artifact",
        input: { title: "Visas" },
      },
    },
    {
      chunks: [],
      tool: {
        name: "create_artifact",
        input: {
          title: "Visas",
          files: [{ path: "index.html", content: broken }],
        },
      },
    },
    { chunks: ["La carte est prête."] },
  );
  await write(page, "Fais une carte des visas.");
  await answered(page, "La carte est prête.");
  // The announcement is its own message, above creation mode.
  await conversation(page)
    .getByText("Je fais la carte des visas.", { exact: true })
    .waitFor();
  const panel = artifactWindow(page, "Visas");
  await panel.getByText("La page a rencontré 1 erreur.").waitFor();
  fake.queue({ chunks: ["Je corrige drawGlobe."] });
  await button(panel, "Corriger").click();
  await answered(page, "Je corrige drawGlobe.");
  await sees(page, brokenProbe);
  await shot(page, "t10-fix-request");
}

/** The page of artifacts: a design started by hand, then an app asked for. */
export async function createsFromThePage(world: World): Promise<void> {
  const { page, fake } = world;
  const toPage = async () => {
    await openWorkspace(page);
    await page.getByRole("link", { name: "Créations", exact: true }).click();
    await sees(page, "Que veux-tu créer ?");
  };
  // The step before leaves its window open over the app.
  await button(artifactWindow(page, "Visas"), "Fermer").click();
  await toPage();
  await button(page, "Modèles").click();
  await shot(page, "artifacts-templates");
  await page.getByRole("button", { name: /^Téléphone Vierge/ }).click();
  await page.waitForURL(/\/artifacts\/[^/]+$/);
  const editor = page;
  // The editor changes it like any other design: a text makes version 2.
  await editor.getByRole("button", { name: "Texte", exact: true }).click();
  await editor.locator('button[aria-label="Plan 1"]').click();
  await showsVersion(editor, 2);
  await shot(page, "artifacts-blank-design");

  // A studio takes the whole screen: its own way back leads to the page.
  await button(page, "Retour aux créations").click();
  await sees(page, "Que veux-tu créer ?");
  fake.queue({ chunks: ["Combien de questions ?"] });
  await button(page, "Modèles").click();
  await page.getByRole("button", { name: /^Quiz/ }).click();
  const asking = page.getByRole("dialog", { name: "Que veux-tu créer ?" });
  await picks(asking, "Créé par", /Pixel/);
  await shot(page, "artifacts-create-app");
  await asking
    .getByRole("textbox", { name: "Décris ce que tu veux créer" })
    .press("Enter");
  // Its own page, where the agent may ask before there is anything to show.
  await page.waitForURL(/\/artifacts\/[^/]+$/);
  await answered(page, "Combien de questions ?");
  await conversation(page).getByText("Crée une application :").waitFor();
  await sees(page, "Rien à afficher pour l'instant");
  await shot(page, "artifacts-making");
  await comesBackToIt(world);
}

/** Left unfinished, it waits among the artifacts, then shows on its page. */
async function comesBackToIt({ page, fake }: World): Promise<void> {
  await page.getByRole("link", { name: "Retour aux créations" }).click();
  await sees(page, "À continuer");
  await shot(page, "artifacts-to-continue");
  await page.getByRole("link", { name: /Un quiz de dix questions/ }).click();
  const quiz = `<!doctype html><title>Quiz</title><body><h1>Dix questions</h1></body>`;
  fake.queue(
    {
      chunks: [],
      tool: {
        name: "begin_artifact",
        input: { title: "Quiz", kind: "app" },
      },
    },
    {
      chunks: [],
      tool: {
        name: "create_artifact",
        input: {
          title: "Quiz",
          files: [{ path: "index.html", content: quiz }],
        },
      },
    },
    { chunks: ["Le quiz est prêt."] },
  );
  await write(page, "Dix questions.");
  await answered(page, "Le quiz est prêt.");
  await page
    .frameLocator('iframe[title="Quiz"]')
    .getByText("Dix questions")
    .waitFor();
  await shot(page, "artifacts-made");
}
