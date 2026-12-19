import { expect } from "vitest";
import {
  answered,
  button,
  gone,
  openWorkspace,
  photo,
  sees,
  shot,
  write,
} from "./actions.ts";
import { createFirstAgent, type Newborn } from "./install.steps.ts";
import type { World } from "./world.ts";

/** The first agent, necessarily one's own, before any workspace (D-283). */
export const nuage: Newborn = { name: "Nuage", handle: "nuage" };

const privateTalk = /\/w\/[^/]+\/t\//;

/** It offers a workspace in the chat; « Maison » is made from the card. */
export async function acceptsAWorkspace(world: World): Promise<void> {
  const { page } = world;
  await sees(page, /on peut ouvrir un workspace/);
  await shot(page, "t26-01-offer");
  await button(page, "Créer un workspace").click();
  expect(await page.locator("#workspace-name").inputValue()).toBe("Maison");
  await button(page, "Icône du workspace").click();
  await page.getByRole("tab", { name: "Emoji" }).click();
  await shot(page, "02b-face-emoji");
  await page.getByRole("tab", { name: "Chat" }).click();
  await shot(page, "02c-face-cat");
  await page.getByRole("tab", { name: "Image" }).click();
  await page
    .locator('input[type="file"]')
    .setInputFiles(await photo(page, "M"));
  await button(page, "Valider").click();
  await button(page, "Choisir").click();
  await page.locator("img[src^='blob:']").waitFor();
  await shot(page, "t26-02-workspace-form");
  await button(page, "Créer Maison").click();
  await page.waitForURL(privateTalk);
}

const tourTexts = [
  /Je te fais faire le tour/,
  /notre conversation privée/,
  /Voici Maison, ton espace de travail/,
  /Les salons/,
  /Donne un objectif/,
  /L’équipe/,
  /Les paramètres :/,
  /je connais Felis par cœur/,
];

/** On arrival the agent shows the app around, one bubble at a time. */
export async function takesTheTour(world: World): Promise<void> {
  const { page } = world;
  const start = page.url();
  const tour = page.getByRole("dialog", { name: "Visite" });
  for (const [index, text] of tourTexts.entries()) {
    await tour.getByText(text).waitFor();
    // The halo glides to its place: the board is taken once it is there.
    await page.waitForTimeout(700);
    await shot(page, `t26-03-tour-${index + 1}`);
    const last = index === tourTexts.length - 1;
    const next = index === 0 ? "C’est parti" : last ? "Terminer" : "Suivant";
    await button(tour, next).click();
  }
  await gone(tour);
  // It ends back in the private talk it started from.
  await page.waitForURL(start);
}

/** Seen again from the status menu, and left at once with Escape. */
export async function replaysTheTour(world: World): Promise<void> {
  const { page } = world;
  await button(page, "Changer mon statut").click();
  await page.getByRole("menuitem", { name: "Revoir la visite" }).click();
  const tour = page.getByRole("dialog", { name: "Visite" });
  await tour.getByText(tourTexts[0] ?? "").waitFor();
  await page.keyboard.press("Escape");
  await gone(tour);
}

/** Asked where a setting is, the agent answers with a card that leads there. */
export async function opensAPlaceCard(world: World): Promise<void> {
  const { page, fake } = world;
  // The card ends the answer: the model is not called again after it.
  fake.queue({
    chunks: ["Je te montre."],
    tool: { name: "show_place", input: { place: "workspace.providers" } },
  });
  await write(page, "Comment ajouter un fournisseur ?");
  await answered(page, "Je te montre.");
  await shot(page, "t26-04-place-card");
  await page
    .getByRole("link", { name: "Ouvrir Fournisseurs · Maison" })
    .click();
  await page.waitForURL(/\/settings\?section=providers/);
  await page.locator('[data-glow="providers"].glow').waitFor();
  await shot(page, "t26-05-place-glow");
}

/** The workspace's own agent, Minou, born from « Maison » for the next steps. */
export async function bornInTheWorkspace(world: World): Promise<void> {
  const { page } = world;
  await page.goto(world.server.origin);
  await openWorkspace(page);
  await page.waitForURL(/\/w\//);
  const home = new URL(page.url()).pathname.split("/")[2] ?? "";
  await page.goto(`${world.server.origin}/welcome/${home}/agent`);
  await createFirstAgent(world);
}
